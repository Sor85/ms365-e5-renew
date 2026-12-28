package notify

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

type fake func(*http.Request) (*http.Response, error)

func (f fake) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func response(body string) *http.Response {
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}
}
func TestPlatformDelivery(t *testing.T) {
	if len(Catalog(true)) != 20 || len(Catalog(false)) != 17 {
		t.Fatal("catalog")
	}
	for _, p := range Catalog(true) {
		t.Run(p.Type, func(t *testing.T) {
			v := Values{"appId": "123", "secret": "test", "target": "12", "scope": "private", "token": "123:fake", "sign": "fake", "agentId": "23", "url": "https://mock.invalid/send?key=abc"}
			if p.Type == "gotify" || p.Type == "onebot" {
				v["server"] = "https://mock.invalid"
			}
			n := 0
			s := Sender{Transport: fake(func(r *http.Request) (*http.Response, error) {
				n++
				if r.URL.Scheme != "https" || r.URL.Host == "" {
					t.Fatal("address")
				}
				if strings.HasSuffix(r.URL.Path, "getAppAccessToken") || strings.HasSuffix(r.URL.Path, "gettoken") {
					return response(`{"access_token":"abc"}`), nil
				}
				if r.Method != "POST" || r.Body == nil {
					t.Fatal("expected post")
				}
				b, _ := io.ReadAll(r.Body)
				if !strings.Contains(string(b), "testcontent") {
					t.Fatal("content missing")
				}
				if p.Type == "dingtalk" && r.URL.Query().Get("sign") == "" {
					t.Fatal("signature missing")
				}
				body := `{"code":0}`
				switch p.Type {
				case "telegram":
					body = `{"ok":true}`
				case "slack":
					body = "ok"
				case "discord", "webhook", "teams":
					body = ""
				case "onebot":
					body = `{"retcode":0}`
				case "wecom", "wecomapp", "dingtalk":
					body = `{"errcode":0}`
				case "pushplus", "bark":
					body = `{"code":200}`
				case "wxpusher":
					body = `{"code":1000}`
				case "pushover":
					body = `{"status":1}`
				case "qq", "ntfy", "gotify":
					body = `{"id":1}`
				}
				return response(body), nil
			})}
			e := s.Send(context.Background(), p.Type, v, "title", "testcontent")
			if p.Type == "email" {
				if e == nil || n != 0 {
					t.Fatal("SMTP without config")
				}
				return
			}
			if e != nil || n == 0 {
				t.Fatal(e, n)
			}
		})
	}
}
func TestRestrictions(t *testing.T) {
	for _, kind := range []string{"webhook", "onebot", "gotify"} {
		if _, ok := Find(kind, false); ok {
			t.Fatal(kind)
		}
	}
	p, _ := Find("telegram", false)
	if _, e := p.Validate(Values{"server": "http://localhost", "token": "123:abc", "target": "1"}, nil, false); e == nil {
		t.Fatal("custom server")
	}
	for k := range hooks {
		p, _ := Find(k, false)
		if _, e := p.Validate(Values{"url": "https://hooks.slack.com.attacker.invalid/services/a/b/c"}, nil, false); e == nil {
			t.Fatal(k)
		}
	}
	n := 0
	s := Sender{Transport: fake(func(r *http.Request) (*http.Response, error) {
		n++
		a := response("")
		a.StatusCode = 307
		a.Header.Set("Location", "http://localhost")
		return a, nil
	})}
	e := s.Send(context.Background(), "webhook", Values{"url": "https://mock.invalid/private-key"}, "a", "b")
	if n != 1 || e == nil || strings.Contains(e.Error(), "private-key") {
		t.Fatal(n, e)
	}
}
func TestTelegramDetect(t *testing.T) {
	n := 0
	s := Sender{Transport: fake(func(r *http.Request) (*http.Response, error) {
		n++
		if n == 1 {
			return response(`{"ok":true,"result":[{"update_id":10,"message":{"chat":{"id":1}}}]}`), nil
		}
		return response(`{"ok":true,"result":[{"update_id":11,"message":{"chat":{"id":-222}}}]}`), nil
	})}
	v, e := s.Detect(context.Background(), "telegram", Values{"token": "123:test"})
	if e != nil || v["target"] != "-222" {
		t.Fatal(v, e)
	}
}

func TestSecretBindingAndRemoval(t *testing.T) {
	p, _ := Find("webhook", true)
	old := Values{"url": "https://one.invalid", "token": "example"}
	input := Values{"url": "https://two.invalid"}
	if _, err := p.Validate(input, old, false); err == nil {
		t.Fatal("reused token")
	}
	if v, err := p.Validate(input, old, false, "token"); err != nil || v["token"] != "" {
		t.Fatal(err)
	}
	if _, err := p.Validate(input, old, false, "url"); err == nil {
		t.Fatal("cleared required field")
	}
	p, _ = Find("email", true)
	old = Values{"server": "smtp.example.org", "user": "a@example.org", "password": "test"}
	input = Values{"target": "b@example.org"}
	if v, err := p.Validate(input, old, false, "password"); err != nil || v["password"] != "" {
		t.Fatal(err)
	}
	p, _ = Find("telegram", true)
	if _, err := p.Validate(Values{"server": "https://new.invalid"}, Values{"token": "123:abc"}, true); err == nil {
		t.Fatal("detect reused token")
	}
}
