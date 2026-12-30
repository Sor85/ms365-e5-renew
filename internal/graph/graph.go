// Package graph 随机调用一批 Microsoft Graph 接口。
package graph

import (
	"context"
	crand "crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/cache"
	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/confidential"
	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/public"
)

type Account struct {
	User, Client string
	Delegated    bool
	Credential   []byte
	Subscription bool // 同时查询 E5 订阅、许可证用量和 OneDrive 容量
}
type Log struct {
	API     string  `json:"api"`
	Result  string  `json:"result"`
	OK      bool    `json:"success"`
	Seconds float64 `json:"seconds"`
}
type Report struct {
	Logs         []Log
	Credential   []byte
	Subscription *Subscription
	Storage      *Storage
	Pause        string        // 非空时立即暂停账号
	Failed       bool          // 整轮未能执行，连续多轮后暂停
	Retry        time.Duration // 限流时至少等待的时间
}
type Client struct {
	Preview bool
	HTTP    *http.Client
}

func New(preview bool) Client {
	return Client{Preview: preview, HTTP: &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

var domain = regexp.MustCompile(`^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$`)

func authority(user string) (string, error) {
	_, tenant, ok := strings.Cut(user, "@")
	if !ok || !domain.MatchString(tenant) {
		return "", errors.New("无效的租户域名")
	}
	return "https://login.microsoftonline.com/" + tenant, nil
}

func scopes() []string {
	list := Permissions(true)
	for i, p := range list {
		list[i] = "https://graph.microsoft.com/" + p
	}
	return list
}

type tokenCache struct{ data []byte }

func (t *tokenCache) Replace(ctx context.Context, u cache.Unmarshaler, _ cache.ReplaceHints) error {
	if len(t.data) == 0 {
		return nil
	}
	return u.Unmarshal(t.data)
}
func (t *tokenCache) Export(ctx context.Context, m cache.Marshaler, _ cache.ExportHints) error {
	b, e := m.Marshal()
	if e == nil {
		t.data = b
	}
	return e
}
func (c Client) public(a Account, t *tokenCache) (public.Client, error) {
	auth, e := authority(a.User)
	if e != nil {
		return public.Client{}, e
	}
	return public.New(a.Client, public.WithAuthority(auth), public.WithCache(t), public.WithHTTPClient(c.HTTP))
}

// Device authorization is only for the running account, never for site sign-in.
func (c Client) Begin(ctx context.Context, a Account) (string, func(context.Context) ([]byte, error), error) {
	if c.Preview {
		return "", nil, errors.New("演示环境未启用微软授权")
	}
	t := &tokenCache{}
	p, e := c.public(a, t)
	if e != nil {
		return "", nil, e
	}
	code, e := p.AcquireTokenByDeviceCode(ctx, scopes())
	if e != nil {
		return "", nil, e
	}
	return code.Result.UserCode, func(ctx context.Context) ([]byte, error) {
		result, e := code.AuthenticationResult(ctx)
		if e != nil || !strings.EqualFold(result.Account.PreferredUsername, a.User) || len(t.data) == 0 {
			return nil, errors.New("授权失败或账号不匹配")
		}
		return t.data, nil
	}, nil
}
func (c Client) token(ctx context.Context, a Account) (string, []byte, error) {
	if a.Delegated {
		t := &tokenCache{data: a.Credential}
		p, e := c.public(a, t)
		if e != nil {
			return "", nil, e
		}
		accounts, e := p.Accounts(ctx)
		if e != nil || len(accounts) != 1 || !strings.EqualFold(accounts[0].PreferredUsername, a.User) {
			return "", nil, errReauthorize
		}
		r, e := p.AcquireTokenSilent(ctx, scopes(), public.WithSilentAccount(accounts[0]))
		return r.AccessToken, t.data, e
	}
	auth, e := authority(a.User)
	if e != nil {
		return "", nil, e
	}
	cred, e := confidential.NewCredFromSecret(string(a.Credential))
	if e != nil {
		return "", nil, e
	}
	p, e := confidential.New(auth, a.Client, cred, confidential.WithHTTPClient(c.HTTP))
	if e != nil {
		return "", nil, e
	}
	r, e := p.AcquireTokenByCredential(ctx, []string{"https://graph.microsoft.com/.default"})
	return r.AccessToken, nil, e
}

var errReauthorize = errors.New("授权已失效，需要重新授权")

// tokenErrors 是重试无法恢复的微软登录错误。
var tokenErrors = []struct{ code, message string }{
	{"AADSTS65001:", "应用程序缺少 API 权限，或添加权限后未重新授权"},
	{"declined scopes are present", "应用程序缺少 API 权限，或添加权限后未重新授权"},
	{"AADSTS700016:", "应用程序不存在此账户中"},
	{"AADSTS7000215:", "客户端机密错误"},
	{"AADSTS7000222:", "客户端机密已过期"},
	{"AADSTS7000218:", "未启用公共客户端"},
	{"AADSTS7000112:", "应用程序处于禁用状态"},
	{"AADSTS90002:", "该账户不存在"},
	{"AADSTS50034:", "该账户不在应用所属的目录中"},
	{"AADSTS50055:", "账户密码已过期，需要更改密码后重新授权"},
	{"AADSTS50173:", errReauthorize.Error()},
	{"AADSTS700082:", errReauthorize.Error()},
	{"AADSTS50076:", "必须使用多重身份验证，需要重新授权"},
	{"AADSTS50079:", "必须使用多重身份验证，需要重新授权"},
	{"AADSTS50005:", "条件访问策略阻止登录"},
	{"AADSTS50196:", "连续多次令牌请求失败，暂时被微软限制"},
}

func tokenFailure(e error, seconds float64) Report {
	r := Report{Failed: true, Logs: []Log{{API: "获取令牌", Result: "令牌获取失败，检查租户、授权和网络", Seconds: seconds}}}
	if e == nil {
		return r
	}
	if errors.Is(e, errReauthorize) {
		r.Pause = e.Error()
	}
	for _, known := range tokenErrors {
		if strings.Contains(e.Error(), known.code) {
			r.Pause = known.message
			break
		}
	}
	if r.Pause != "" {
		r.Logs[0].Result = r.Pause
	}
	return r
}

// pick 随机选取至少一个接口，顺序也随机。
func pick(delegated bool) []api {
	list := available(delegated)
	rand.Shuffle(len(list), func(i, j int) { list[i], list[j] = list[j], list[i] })
	return list[:1+rand.IntN(len(list)-1)]
}

func (c Client) Run(ctx context.Context, a Account) Report {
	list := pick(a.Delegated)
	if c.Preview {
		r := Report{}
		if a.Subscription {
			r.Subscription, r.Storage = sample()
		}
		for _, item := range list {
			r.Logs = append(r.Logs, Log{API: item.name, Result: "模拟成功，未访问 Microsoft Graph", OK: true})
		}
		return r
	}
	start := time.Now()
	token, updated, e := c.token(ctx, a)
	if e != nil || token == "" {
		return tokenFailure(e, time.Since(start).Seconds())
	}
	var subscription *Subscription
	var storage *Storage
	if a.Subscription {
		var wg sync.WaitGroup
		wg.Go(func() { subscription = c.subscription(ctx, token) })
		wg.Go(func() { storage = c.storage(ctx, token, a) })
		wg.Wait()
	}
	r := c.calls(ctx, token, a, list)
	r.Credential, r.Subscription, r.Storage = updated, subscription, storage
	return r
}

// calls 调用全部指定接口。单个接口失败只记录，失败率过高才暂停。
func (c Client) calls(ctx context.Context, token string, a Account, list []api) Report {
	r := Report{Logs: make([]Log, len(list))}
	waits := make([]time.Duration, len(list))
	throttled := make([]bool, len(list))
	// 同一邮箱最多允许 4 个并发请求
	slots := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for i, item := range list {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			r.Logs[i], waits[i], throttled[i] = c.call(ctx, token, a, item)
		})
	}
	wg.Wait()
	r.Retry = slices.Max(waits)
	failed := 0
	for i, l := range r.Logs {
		if !l.OK && !throttled[i] {
			failed++
		}
	}
	if len(list) >= 10 && failed*10 > len(list)*7 {
		r.Pause = "错误率过高，可能由应用缺少权限、新账号未初始化或网络波动造成"
	}
	return r
}

// call 调用一个接口，限流时每秒重试，微软要求等待更久时留到下一轮。
func (c Client) call(ctx context.Context, token string, a Account, item api) (l Log, wait time.Duration, throttled bool) {
	start := time.Now()
	l.API = item.name
	defer func() { l.Seconds = time.Since(start).Seconds() }()
	target := item.url(a)
	for attempt := 1; ; attempt++ {
		var status int
		status, l.Result, wait = c.send(ctx, token, target, item.path == upload, nil)
		l.OK = status >= 200 && status < 300
		throttled = status == http.StatusTooManyRequests
		if !throttled || attempt == 10 || wait > 5*time.Second {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(max(time.Second, wait)):
		}
	}
}

// send 发送一次请求，out 非空时解析成功响应的内容。
func (c Client) send(ctx context.Context, token, target string, write bool, out any) (int, string, time.Duration) {
	method, body := http.MethodGet, io.Reader(nil)
	if write {
		method, body = http.MethodPut, strings.NewReader(crand.Text())
	}
	req, e := http.NewRequestWithContext(ctx, method, target, body)
	if e != nil {
		return 0, "请求地址无效", 0
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if write {
		req.Header.Set("Content-Type", "text/plain; charset=utf-8")
	}
	res, e := c.HTTP.Do(req)
	if e != nil {
		return 0, "网络连接失败", 0
	}
	defer res.Body.Close()
	result := fmt.Sprintf("HTTP %d", res.StatusCode)
	if res.StatusCode >= 300 {
		// 只记录微软返回的错误说明，不保存成功响应中的数据
		var data struct {
			Error struct{ Code, Message string }
		}
		if json.NewDecoder(io.LimitReader(res.Body, 1<<16)).Decode(&data) == nil && data.Error.Code != "" {
			text := []rune(data.Error.Code + "：" + data.Error.Message)
			result += " " + string(text[:min(len(text), 300)])
		}
	}
	if out != nil && res.StatusCode == http.StatusOK && json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(out) != nil {
		return 0, "返回内容无法解析", 0
	}
	var wait time.Duration
	if raw := res.Header.Get("Retry-After"); raw != "" {
		if n, e := strconv.Atoi(raw); e == nil && n > 0 {
			wait = time.Duration(min(n, 86400)) * time.Second
		} else if d, e := http.ParseTime(raw); e == nil {
			wait = min(max(0, time.Until(d)), 24*time.Hour)
		}
	}
	return res.StatusCode, result, wait
}
