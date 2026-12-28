package graph

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type rt func(*http.Request) (*http.Response, error)

func (f rt) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestGraphRead(t *testing.T) {
	c := New(false)
	for _, status := range []int{200, 403, 429} {
		c.HTTP.Transport = rt(func(r *http.Request) (*http.Response, error) {
			if r.Method != "GET" || r.URL.Host != "graph.microsoft.com" || r.Header.Get("Authorization") != "Bearer mock" {
				t.Fatal("unexpected request")
			}
			return &http.Response{StatusCode: status, Header: http.Header{"Retry-After": {"120"}}, Body: io.NopCloser(strings.NewReader(`{"id":"private"}`))}, nil
		})
		l, delay, code := c.read(t.Context(), "mock", "me", "id")
		if code != status || l.OK != (status == 200) || delay != 120*time.Second || strings.Contains(l.Result, "private") {
			t.Fatal(l, delay)
		}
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
