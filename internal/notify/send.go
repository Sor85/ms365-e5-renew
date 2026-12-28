package notify

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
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
)

type payload = map[string]any
type Sender struct {
	Preview   bool
	Transport http.RoundTripper
	SMTP      SMTP
}
type call struct {
	ctx    context.Context
	client *http.Client
}

func (s Sender) start(ctx context.Context) call {
	return call{ctx, &http.Client{Transport: s.Transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

var rejected = errors.New("平台拒绝请求或未返回预期数据")
var network = errors.New("连接失败或请求超时")

func (c call) request(addr string, data any, auth string) ([]byte, error) {
	method := "POST"
	var body io.Reader
	mime := "application/json"
	switch d := data.(type) {
	case nil:
		method = "GET"
	case url.Values:
		mime = "application/x-www-form-urlencoded"
		body = strings.NewReader(d.Encode())
	default:
		b, e := json.Marshal(d)
		if e != nil {
			return nil, rejected
		}
		body = bytes.NewReader(b)
	}
	req, e := http.NewRequestWithContext(c.ctx, method, addr, body)
	if e != nil {
		return nil, rejected
	}
	if data != nil {
		req.Header.Set("Content-Type", mime)
	}
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	res, e := c.client.Do(req)
	if e != nil {
		return nil, network
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("平台返回 HTTP %d", res.StatusCode)
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if e != nil {
		return nil, network
	}
	return b, nil
}
func sign(key, text string) string {
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte(text))
	return base64.StdEncoding.EncodeToString(m.Sum(nil))
}
func (v Values) base(def string) string {
	if v["server"] != "" {
		return strings.TrimRight(v["server"], "/")
	}
	return def
}
func (v Values) bearer() string {
	if v["token"] != "" {
		return "Bearer " + v["token"]
	}
	return ""
}
func (v Values) telegram() string {
	return v.base("https://api.telegram.org") + "/bot" + v["token"] + "/"
}
func trim(text string, n int) string {
	r := []rune(text)
	if len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return text
}
func (c call) qqAuth(v Values) (string, error) {
	b, e := c.request("https://bots.qq.com/app/getAppAccessToken", payload{"appId": v["appId"], "clientSecret": v["secret"]}, "")
	if e != nil {
		return "", e
	}
	var a struct {
		Token string `json:"access_token"`
	}
	if json.Unmarshal(b, &a) != nil || a.Token == "" {
		return "", rejected
	}
	return "QQBot " + a.Token, nil
}

var sc3 = regexp.MustCompile(`^sctp(\d+)t`)

func (s Sender) Send(ctx context.Context, kind string, v Values, title, content string) error {
	if s.Preview && !previewAllowed(kind, v) {
		return errors.New("预览站仅允许使用本地模拟接口")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	c := s.start(ctx)
	addr, auth := v["url"], ""
	var data any
	token, target := v["token"], v["target"]
	text := title + "\n" + content
	switch kind {
	case "email":
		return s.SMTP.send(ctx, v, title, content)
	case "telegram":
		addr = v.telegram() + "sendMessage"
		data = payload{"chat_id": target, "text": trim(text, 4096)}
	case "qq":
		var e error
		auth, e = c.qqAuth(v)
		if e != nil {
			return e
		}
		path := "users"
		if v["scope"] == "group" {
			path = "groups"
		}
		addr = "https://api.bot.qq.com/v2/" + path + "/" + target + "/messages"
		data = payload{"msg_type": 0, "content": strings.ReplaceAll(trim(text, 1000), ".", "．")}
	case "onebot":
		addr = v.base("") + "/send_" + v["scope"] + "_msg"
		key := "user_id"
		if v["scope"] == "group" {
			key = "group_id"
		}
		id, _ := strconv.ParseInt(target, 10, 64)
		auth = v.bearer()
		data = payload{key: id, "message": text, "auto_escape": true}
	case "wecom", "dingtalk", "wecomapp":
		d := payload{"msgtype": "text", "text": payload{"content": trim(text, 680)}}
		data = d
		if kind == "dingtalk" && v["sign"] != "" {
			ts := strconv.FormatInt(time.Now().UnixMilli(), 10)
			addr += "&timestamp=" + ts + "&sign=" + url.QueryEscape(sign(v["sign"], ts+"\n"+v["sign"]))
		}
		if kind == "wecomapp" {
			q := url.Values{"corpid": {v["corpId"]}, "corpsecret": {v["secret"]}}
			b, e := c.request("https://qyapi.weixin.qq.com/cgi-bin/gettoken?"+q.Encode(), nil, "")
			if e != nil {
				return e
			}
			var a struct {
				Token string `json:"access_token"`
			}
			if json.Unmarshal(b, &a) != nil || a.Token == "" {
				return rejected
			}
			addr = "https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=" + url.QueryEscape(a.Token)
			d["touser"] = target
			d["agentid"], _ = strconv.ParseInt(v["agentId"], 10, 64)
		}
	case "feishu":
		d := payload{"msg_type": "text", "content": payload{"text": text}}
		if v["sign"] != "" {
			ts := strconv.FormatInt(time.Now().Unix(), 10)
			d["timestamp"] = ts
			d["sign"] = sign(ts+"\n"+v["sign"], "")
		}
		data = d
	case "serverchan":
		base := "https://sctapi.ftqq.com/"
		if m := sc3.FindStringSubmatch(token); m != nil {
			base = "https://" + m[1] + ".push.ft07.com/send/"
		}
		addr = base + token + ".send"
		data = url.Values{"title": {title}, "desp": {content}}
	case "pushplus":
		addr = "https://www.pushplus.plus/send"
		data = payload{"token": token, "title": title, "content": content, "topic": target, "template": "txt"}
	case "wxpusher":
		addr = "https://wxpusher.zjiecode.com/api/send/message"
		d := payload{"appToken": token, "content": text, "summary": title, "contentType": 1}
		if number(target) {
			id, _ := strconv.ParseInt(target, 10, 64)
			d["topicIds"] = []int64{id}
		} else {
			d["uids"] = []string{target}
		}
		data = d
	case "bark":
		addr = v.base("https://api.day.app") + "/push"
		data = payload{"device_key": token, "title": title, "body": content, "group": "MS365 E5 Renew"}
	case "pushdeer":
		addr = v.base("https://api2.pushdeer.com") + "/message/push"
		data = url.Values{"pushkey": {token}, "text": {title}, "desp": {content}, "type": {"text"}}
	case "discord":
		data = payload{"content": trim(text, 2000), "allowed_mentions": payload{"parse": []string{}}}
	case "slack":
		data = payload{"text": text, "mrkdwn": false}
	case "teams":
		card := payload{"type": "AdaptiveCard", "version": "1.2", "body": []payload{{"type": "TextBlock", "text": text, "wrap": true}}}
		data = payload{"type": "message", "attachments": []payload{{"contentType": "application/vnd.microsoft.card.adaptive", "content": card}}}
	case "ntfy":
		addr = v.base("https://ntfy.sh")
		auth = v.bearer()
		data = payload{"topic": v["topic"], "title": title, "message": content}
	case "gotify":
		addr = v.base("") + "/message"
		auth = v.bearer()
		data = payload{"title": title, "message": content}
	case "pushover":
		addr = "https://api.pushover.net/1/messages.json"
		data = url.Values{"token": {token}, "user": {v["user"]}, "title": {title}, "message": {trim(content, 1024)}}
	case "webhook":
		auth = v.bearer()
		data = payload{"title": title, "content": content}
	default:
		return rejected
	}
	b, e := c.request(addr, data, auth)
	if e != nil {
		return e
	}
	return check(kind, b)
}
func check(kind string, b []byte) error {
	switch kind {
	case "webhook", "discord", "teams":
		return nil
	case "slack":
		if strings.TrimSpace(string(b)) == "ok" {
			return nil
		}
		return rejected
	}
	var obj map[string]json.RawMessage
	if json.Unmarshal(b, &obj) != nil {
		return rejected
	}
	key, want := "code", "0"
	switch kind {
	case "telegram":
		key, want = "ok", "true"
	case "wecom", "wecomapp", "dingtalk":
		key = "errcode"
	case "pushplus", "bark":
		want = "200"
	case "wxpusher":
		want = "1000"
	case "onebot":
		key = "retcode"
	case "pushover":
		key, want = "status", "1"
	case "qq", "ntfy", "gotify":
		if len(obj["id"]) > 0 && string(obj["id"]) != "null" && string(obj["id"]) != `""` {
			return nil
		}
		return rejected
	}
	if string(obj[key]) != want {
		return rejected
	}
	return nil
}

func previewAllowed(kind string, v Values) bool {
	return (kind == "onebot" || kind == "telegram") && v["server"] == "http://127.0.0.1:1068"
}

func Retryable(err error) bool { return errors.Is(err, network) }
