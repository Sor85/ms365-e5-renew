// Package graph runs a small, read-only set of Graph integration checks.
package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/cache"
	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/confidential"
	"github.com/AzureAD/microsoft-authentication-library-for-go/apps/public"
)

type Account struct {
	User, Client string
	Delegated    bool
	Credential   []byte
}
type Log struct {
	API     string  `json:"api"`
	Result  string  `json:"result"`
	OK      bool    `json:"success"`
	Seconds float64 `json:"seconds"`
}
type Report struct {
	Logs       []Log
	Credential []byte
	Permanent  bool
	Throttled  bool
	Retry      time.Duration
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

var scopes = []string{"https://graph.microsoft.com/User.Read"}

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
	code, e := p.AcquireTokenByDeviceCode(ctx, scopes)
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
			return "", nil, errors.New("需重新授权")
		}
		r, e := p.AcquireTokenSilent(ctx, scopes, public.WithSilentAccount(accounts[0]))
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
func (c Client) Run(ctx context.Context, a Account) Report {
	if c.Preview {
		return Report{Logs: []Log{{API: "模拟 · 账号检查", Result: "模拟成功，未访问 Microsoft Graph", OK: true}}}
	}
	start := time.Now()
	token, updated, e := c.token(ctx, a)
	if e != nil || token == "" {
		return Report{Logs: []Log{{API: "获取令牌", Result: "令牌获取失败，检查租户、授权和网络", Seconds: time.Since(start).Seconds()}}}
	}
	path := "users/" + url.PathEscape(a.User)
	if a.Delegated {
		path = "me"
	}
	l, wait, status := c.read(ctx, token, path, "id")
	r := Report{Credential: updated, Logs: []Log{l}}
	if !l.OK {
		r.Permanent = status == 401 || status == 403 || status == 404
		r.Throttled = status == http.StatusTooManyRequests
		r.Retry = wait
	}
	return r
}
func (c Client) read(ctx context.Context, token, path, field string) (Log, time.Duration, int) {
	start := time.Now()
	l := Log{API: "用户资料 · " + field, Result: "网络连接失败"}
	req, e := http.NewRequestWithContext(ctx, "GET", "https://graph.microsoft.com/v1.0/"+path+"?$select="+field, nil)
	if e != nil {
		return l, 0, 0
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, e := c.HTTP.Do(req)
	l.Seconds = time.Since(start).Seconds()
	if e != nil {
		return l, 0, 0
	}
	defer res.Body.Close()
	l.Result = fmt.Sprintf("HTTP %d", res.StatusCode)
	var wait time.Duration
	if res.StatusCode == 200 {
		var data map[string]json.RawMessage
		if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&data) == nil && data[field] != nil {
			l.OK = true
		} else {
			l.Result = "返回的用户资料不完整"
		}
	}
	if raw := res.Header.Get("Retry-After"); raw != "" {
		if n, e := strconv.Atoi(raw); e == nil && n > 0 {
			wait = time.Duration(min(n, 86400)) * time.Second
		} else if d, e := http.ParseTime(raw); e == nil {
			wait = time.Until(d)
		}
	}
	return l, wait, res.StatusCode
}
