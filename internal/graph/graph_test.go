package graph

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type rt func(*http.Request) (*http.Response, error)

func (f rt) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func answer(status int, body string, header http.Header) *http.Response {
	if header == nil {
		header = http.Header{}
	}
	return &http.Response{StatusCode: status, Header: header, Body: io.NopCloser(strings.NewReader(body))}
}

func TestCatalog(t *testing.T) {
	if len(available(true)) != 37 || len(available(false)) != 27 || len(Permissions(true)) != 14 || len(Permissions(false)) != 10 {
		t.Fatal(len(available(true)), len(available(false)), Permissions(true), Permissions(false))
	}
	for range 200 {
		seen := map[string]bool{}
		for _, item := range pick(false) {
			if !item.app || seen[item.name] {
				t.Fatal(item.name)
			}
			seen[item.name] = true
		}
		if len(seen) == 0 {
			t.Fatal("empty selection")
		}
	}
}

func TestCalls(t *testing.T) {
	for _, delegated := range []bool{true, false} {
		var writes atomic.Int32
		c := New(false)
		c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) {
			path := r.URL.Path
			if r.URL.Host != "graph.microsoft.com" || !strings.HasPrefix(path, "/beta/") || strings.Contains(path, "{random}") || r.Header.Get("Authorization") != "Bearer mock" {
				t.Error("unexpected request", r.URL)
			}
			if !delegated && strings.Contains(path, "/me/") || delegated && strings.HasPrefix(path, "/beta/users/") {
				t.Error("wrong identity", path)
			}
			if r.Method != "GET" {
				writes.Add(1)
				body, _ := io.ReadAll(r.Body)
				if r.Method != "PUT" || !strings.Contains(path, "/drive/root:/程序自动创建的文件夹/") || len(body) == 0 {
					t.Error("unexpected write", r.Method, path)
				}
			}
			return answer(200, `{"value":"private"}`, nil), nil
		})
		list := available(delegated)
		r := c.calls(t.Context(), "mock", Account{User: "a@b.net", Delegated: delegated}, list)
		if len(r.Logs) != len(list) || r.Pause != "" || writes.Load() != 1 {
			t.Fatal(len(r.Logs), r.Pause, writes.Load())
		}
		for _, l := range r.Logs {
			if !l.OK || strings.Contains(l.Result, "private") {
				t.Fatal(l)
			}
		}
	}
}

func TestFailureRate(t *testing.T) {
	for _, tt := range []struct {
		total, denied int
		paused        bool
	}{{9, 9, false}, {10, 7, false}, {10, 8, true}} {
		var n atomic.Int32
		c := New(false)
		c.HTTP.Transport = rt(func(*http.Request) (*http.Response, error) {
			if int(n.Add(1)) <= tt.denied {
				return answer(403, `{"error":{"code":"ErrorAccessDenied","message":"denied"}}`, nil), nil
			}
			return answer(200, `{}`, nil), nil
		})
		r := c.calls(t.Context(), "mock", Account{User: "a@b.net"}, available(false)[:tt.total])
		if (r.Pause != "") != tt.paused || !strings.Contains(fmt.Sprint(r.Logs), "HTTP 403 ErrorAccessDenied：denied") {
			t.Fatal(tt, r)
		}
	}
}

func TestThrottle(t *testing.T) {
	var n atomic.Int32
	c := New(false)
	c.HTTP.Transport = rt(func(*http.Request) (*http.Response, error) {
		if n.Add(1) == 1 {
			return answer(429, "", nil), nil
		}
		return answer(200, `{}`, nil), nil
	})
	if r := c.calls(t.Context(), "mock", Account{User: "a@b.net"}, available(false)[:1]); !r.Logs[0].OK || n.Load() != 2 {
		t.Fatal(r, n.Load())
	}
	c.HTTP.Transport = rt(func(*http.Request) (*http.Response, error) {
		return answer(429, "", http.Header{"Retry-After": {"120"}}), nil
	})
	if r := c.calls(t.Context(), "mock", Account{User: "a@b.net"}, available(false)[:10]); r.Logs[0].OK || r.Pause != "" || r.Retry != 2*time.Minute {
		t.Fatal(r)
	}
}

func TestTokenFailure(t *testing.T) {
	for code, paused := range map[string]bool{"AADSTS7000215: bad secret": true, "AADSTS90033: transient": false} {
		c := New(false)
		c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) {
			header := http.Header{"Content-Type": {"application/json"}}
			if r.Method == "GET" {
				base := "https://login.microsoftonline.com/b.net"
				return answer(200, `{"tenant_discovery_endpoint":"`+base+`/v2.0/.well-known/openid-configuration","authorization_endpoint":"`+base+`/authorize","token_endpoint":"`+base+`/token","issuer":"`+base+`/v2.0","metadata":[]}`, header), nil
			}
			return answer(401, `{"error":"invalid_client","error_description":"`+code+`"}`, header), nil
		})
		r := c.Run(t.Context(), Account{User: "a@b.net", Client: "app", Credential: []byte("mock")})
		if !r.Failed || (r.Pause == "客户端机密错误") != paused || (r.Pause != "") != paused {
			t.Fatal(code, r)
		}
	}
}
func TestSubscription(t *testing.T) {
	c := New(false)
	reply := func(status int, body string) *Subscription {
		c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) {
			if strings.HasSuffix(r.URL.Path, "/subscribedSkus") {
				return answer(200, `{"value":[{"skuPartNumber":"SPE_E5","consumedUnits":3},{"skuPartNumber":"DEVELOPERPACK_E5","consumedUnits":14,"prepaidUnits":{"enabled":20,"warning":5}}]}`, nil), nil
			}
			if r.Method != "GET" || r.URL.String() != "https://graph.microsoft.com/v1.0/directory/subscriptions" {
				t.Error("unexpected request", r.URL)
			}
			return answer(status, body, nil), nil
		})
		return c.subscription(t.Context(), "mock")
	}
	s := reply(200, `{"value":[
		{"skuPartNumber":"FLOW_FREE","status":"Enabled","nextLifecycleDateTime":null},
		{"skuPartNumber":"SPE_E5","status":"Enabled","nextLifecycleDateTime":"2028-01-01T00:00:00Z"},
		{"skuPartNumber":"DEVELOPERPACK_E5","status":"Suspended","nextLifecycleDateTime":"2027-09-01T00:00:00Z"},
		{"skuPartNumber":"DEVELOPERPACK_E5","status":"Enabled","totalLicenses":25,"createdDateTime":"2026-01-01T00:00:00Z","nextLifecycleDateTime":"2027-02-01T00:00:00Z"}]}`)
	if s.Error != "" || s.SKU != "DEVELOPERPACK_E5" || s.Status != "Enabled" || s.Licenses != 25 || s.Assigned == nil || *s.Assigned != 14 || s.LicenseError != "" || s.Created == nil || s.Expires.Format(time.DateOnly) != "2027-02-01" {
		t.Fatal(s)
	}
	for _, tt := range []struct {
		status     int
		body, want string
	}{{200, `{"value":[{"skuPartNumber":"FLOW_FREE"}]}`, "没有 E5 订阅"}, {200, `{"value":[{"skuPartNumber":"SPE_E5","nextLifecycleDateTime":"bad"}]}`, "无法解析"}, {403, `{"error":{"code":"Authorization_RequestDenied","message":"denied"}}`, "Authorization_RequestDenied"}} {
		if s := reply(tt.status, tt.body); !strings.Contains(s.Error, tt.want) {
			t.Fatal(s)
		}
	}
}

func TestStorage(t *testing.T) {
	c := New(false)
	for _, delegated := range []bool{true, false} {
		want := "/v1.0/me/drive"
		if !delegated {
			want = "/v1.0/users/a@b.net/drive"
		}
		body, status := `{"quota":{"total":1000,"remaining":0}}`, 200
		c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) {
			if r.Method != "GET" || r.URL.Path != want {
				t.Error("unexpected request", r.URL)
			}
			return answer(status, body, nil), nil
		})
		a := Account{User: "a@b.net", Delegated: delegated}
		if s := c.storage(t.Context(), "mock", a); s.Error != "" || s.Total != 1000 || s.Remaining != 0 {
			t.Fatal(s)
		}
		body = `{"quota":{}}`
		if s := c.storage(t.Context(), "mock", a); s.Error == "" {
			t.Fatal("missing quota accepted")
		}
		status = 404
		if s := c.storage(t.Context(), "mock", a); s.Error != "HTTP 404" {
			t.Fatal(s)
		}
	}
}

func TestLicenseFailure(t *testing.T) {
	c := New(false)
	c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) { return answer(403, "", nil), nil })
	s := &Subscription{SKU: "DEVELOPERPACK_E5", Licenses: 25}
	if c.licenses(t.Context(), "mock", s); s.Error != "" || s.LicenseError != "HTTP 403" || s.Licenses != 25 || s.Assigned != nil {
		t.Fatal(s)
	}
}

func TestAuthority(t *testing.T) {
	for _, v := range []string{"name@bad/path", "a@evil.net?x", "spam", "x@a@b.net"} {
		if _, e := authority(v); e == nil {
			t.Fatal(v)
		}
	}
	if _, e := authority("u@example.org"); e != nil {
		t.Fatal(e)
	}
}
