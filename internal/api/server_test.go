package api

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"renew.local/server/internal/security"
	"renew.local/server/internal/storage"
	"sync"
	"testing"
	"time"
)

type client struct {
	h      http.Handler
	cookie *http.Cookie
	token  string
}

func (c *client) call(method, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "/api/"+path, bytes.NewBufferString(body))
	if c.cookie != nil {
		r.AddCookie(c.cookie)
	}
	r.Header.Set("RequestVerificationToken", c.token)
	w := httptest.NewRecorder()
	c.h.ServeHTTP(w, r)
	if cs := w.Result().Cookies(); len(cs) > 0 {
		c.cookie = cs[0]
	}
	return w
}
func (c *client) refresh(t *testing.T) {
	t.Helper()
	var v struct{ Token string }
	w := c.call("GET", "session", "")
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &v) != nil || v.Token == "" {
		t.Fatal(w.Body.String())
	}
	c.token = v.Token
}
func check(t *testing.T, w *httptest.ResponseRecorder, code int) {
	t.Helper()
	if w.Code != code {
		t.Fatalf("want %d, got %d: %s", code, w.Code, w.Body)
	}
}
func fixture(t *testing.T) *server {
	dir := t.TempDir()
	v, e := security.Vault(dir)
	if e != nil {
		t.Fatal(e)
	}
	db, e := storage.Open(dir)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { db.Close() })
	return &server{db: db, vault: v}
}

const setupBody = `{"password":"example-1234","confirmPassword":"example-1234"}`

func TestSessionLifecycle(t *testing.T) {
	s := fixture(t)
	c := client{h: New(s.db, s.vault, false)}
	check(t, c.call("GET", "profile", ""), 401)
	check(t, c.call("POST", "setup", setupBody), 403)
	c.refresh(t)
	check(t, c.call("POST", "setup", `{"password":"abc","confirmPassword":"abc"}`), 400)
	check(t, c.call("POST", "setup", setupBody), 204)
	check(t, c.call("POST", "logout", ""), 403)
	c.refresh(t)
	old := c
	check(t, c.call("POST", "logout", ""), 204)
	check(t, old.call("GET", "profile", ""), 401)
	c.refresh(t)
	check(t, c.call("POST", "login", `{"password":"example-1234"}`), 204)
	c.refresh(t)
	check(t, c.call("GET", "admin/users", ""), 200)
	check(t, c.call("PUT", "profile", `{"name":"demo","quota":9}`), 403)
	check(t, c.call("PUT", "profile", `{"name":"demo"}`), 204)
}
func TestAtomicSetup(t *testing.T) {
	s := fixture(t)
	h := New(s.db, s.vault, false)
	a, b := client{h: h}, client{h: h}
	a.refresh(t)
	b.refresh(t)
	var wg sync.WaitGroup
	codes := make(chan int, 2)
	for _, c := range []client{a, b} {
		wg.Go(func() { codes <- c.call("POST", "setup", setupBody).Code })
	}
	wg.Wait()
	if (<-codes)+(<-codes) != 204+409 {
		t.Fatal("setup must succeed only once")
	}
}
func TestAccounts(t *testing.T) {
	s := fixture(t)
	h := New(s.db, s.vault, false)
	makeUser := func(name string) client {
		token := rand.Text()
		res, e := s.db.Exec(`INSERT INTO users(name,quota,created) VALUES(?,1,'2026-01-01')`, name)
		if e != nil {
			t.Fatal(e)
		}
		id, _ := res.LastInsertId()
		_, e = s.db.Exec(`INSERT INTO sessions VALUES(?,?,?)`, hash(token), id, time.Now().Unix()+60)
		if e != nil {
			t.Fatal(e)
		}
		c := client{h: h, cookie: &http.Cookie{Name: cookieName, Value: token}}
		c.refresh(t)
		return c
	}
	a, b := makeUser("alpha"), makeUser("beta")
	check(t, a.call("GET", "admin/users", ""), 403)
	body := `{"userName":"demo@example.org","clientId":"10000000-0000-4000-8000-000000000000","secret":"simulation-only","isLogin":false}`
	check(t, a.call("POST", "accounts", body), 204)
	check(t, a.call("POST", "accounts", body), 409)
	var id string
	var blob []byte
	if e := s.db.QueryRow(`SELECT id,credential FROM accounts`).Scan(&id, &blob); e != nil {
		t.Fatal(e)
	}
	p := "accounts/" + id
	check(t, b.call("GET", p, ""), 404)
	check(t, b.call("PUT", p, body), 404)
	check(t, b.call("DELETE", p, ""), 404)
	w := a.call("GET", "accounts", "")
	check(t, w, 200)
	if bytes.Contains(blob, []byte("simulation-only")) || bytes.Contains(w.Body.Bytes(), []byte("simulation-only")) {
		t.Fatal("plaintext exposed")
	}
	plain, e := s.vault.Open(nil, nil, blob, []byte("account:"+id))
	if e != nil || string(plain) != "simulation-only" {
		t.Fatal("decrypt failed")
	}
	check(t, a.call("DELETE", p, ""), 204)
}
func TestMissingKey(t *testing.T) {
	d := t.TempDir()
	if e := os.WriteFile(d+"/renew.db", nil, 0600); e != nil {
		t.Fatal(e)
	}
	if _, e := security.Vault(d); e == nil {
		t.Fatal("lost key must block startup")
	}
}

func TestLocalRegistration(t *testing.T) {
	s := fixture(t)
	h := New(s.db, s.vault, false)
	admin, c := client{h: h}, client{h: h}
	admin.refresh(t)
	check(t, admin.call("POST", "setup", setupBody), 204)
	admin.refresh(t)
	c.refresh(t)
	const body = `{"name":"local_user","password":"example-1234","confirmPassword":"example-1234"}`
	const login = `{"name":"LOCAL_USER","password":"example-1234"}`
	check(t, c.call("POST", "register", body), 403)
	check(t, admin.call("PUT", "admin/system", `{"allowRegister":true,"defaultQuota":3,"autoResumeInterval":30}`), 204)
	check(t, c.call("POST", "register", body), 204)
	c.refresh(t)
	var id string
	var quota, status int
	if e := s.db.QueryRow(`SELECT id,quota,status FROM users WHERE name='local_user' AND admin=0`).Scan(&id, &quota, &status); e != nil || quota != 3 || status != 0 {
		t.Fatal(e, quota, status)
	}
	if id != "2" {
		t.Fatal("uid", id)
	}
	check(t, admin.call("GET", "admin/users/2", ""), 200)
	check(t, admin.call("GET", "admin/users/none", ""), 404)
	check(t, c.call("GET", "accounts", ""), 403)
	check(t, c.call("POST", "activate", ""), 204)
	check(t, admin.call("PUT", "profile", `{"name":"operator"}`), 204)
	check(t, c.call("PUT", "profile", `{"name":"AdMin"}`), 400)
	check(t, c.call("GET", "admin/system", ""), 403)
	check(t, c.call("POST", "logout", ""), 204)
	c.refresh(t)
	check(t, c.call("POST", "register", `{"name":"LOCAL_USER","password":"example-1234","confirmPassword":"example-1234"}`), 409)
	check(t, admin.call("PUT", "admin/system", `{"allowRegister":false,"defaultQuota":1,"autoResumeInterval":30}`), 204)
	check(t, c.call("POST", "login", login), 204)
	c.refresh(t)
	check(t, c.call("GET", "profile", ""), 200)
	check(t, c.call("POST", "accounts", `{"userName":"demo@example.org","clientId":"10000000-0000-4000-8000-000000000000","secret":"simulation-only"}`), 204)
	route := "admin/users/" + id
	check(t, admin.call("POST", route+"/block", ""), 204)
	check(t, c.call("GET", "profile", ""), 401)
	check(t, c.call("POST", "login", login), 401)
	var n int
	if e := s.db.QueryRow(`SELECT count(*) FROM accounts WHERE owner=?`, id).Scan(&n); e != nil || n != 0 {
		t.Fatal(e, n)
	}
	check(t, admin.call("POST", route+"/unblock", ""), 204)
	check(t, c.call("POST", "login", login), 204)
	c.refresh(t)
	check(t, c.call("GET", "profile", ""), 403)
	check(t, c.call("POST", "activate", ""), 204)
	check(t, c.call("DELETE", "profile", ""), 204)
	check(t, admin.call("GET", route, ""), 404)
	check(t, admin.call("DELETE", "profile", ""), 403)
}
func TestMonitor(t *testing.T) {
	s := fixture(t)
	c := client{h: New(s.db, s.vault, false)}
	c.refresh(t)
	check(t, c.call("POST", "setup", setupBody), 204)
	c.refresh(t)
	check(t, c.call("GET", "accounts/permissions", ""), 200)
	check(t, c.call("POST", "accounts", `{"userName":"demo@example.org","clientId":"10000000-0000-4000-8000-000000000000","secret":"simulation-only"}`), 204)
	_, e := s.db.Exec(`INSERT INTO counters SELECT ?,id,delegated,'demo',3,1,2.5 FROM accounts`, time.Now().Format(time.DateOnly))
	if e != nil {
		t.Fatal(e)
	}
	w := c.call("GET", "admin/monitor", "")
	check(t, w, 200)
	var stats struct{ Today, Yesterday struct{ Total counts } }
	if json.Unmarshal(w.Body.Bytes(), &stats) != nil || stats.Today.Total.Success != 2 || stats.Yesterday.Total.Request != 0 {
		t.Fatal(w.Body.String())
	}
	check(t, c.call("GET", "admin/system", ""), 200)
}
func TestDeviceAuthorizationBoundToSessionAndAccount(t *testing.T) {
	s := fixture(t)
	s.csrfKey = []byte(rand.Text())
	r := httptest.NewRequest("POST", "/api/accounts", nil)
	r.AddCookie(&http.Cookie{Name: cookieName, Value: "first"})
	key := s.token(cookie(r))
	v := &authorization{cancel: func() {}, ticket: "one", user: "a@example.org", client: "client", expiry: time.Now().Add(time.Minute), ready: make(chan struct{}), data: []byte("fake-cache")}
	s.flows.items = map[string]*authorization{key: v}
	if s.authorized(r, "one", v.user, v.client) != nil {
		t.Fatal("pending")
	}
	close(v.ready)
	if s.authorized(httptest.NewRequest("POST", "/", nil), "one", v.user, v.client) != nil || s.authorized(r, "one", "b@example.org", v.client) != nil || s.authorized(r, "two", v.user, v.client) != nil {
		t.Fatal("wrong binding")
	}
	if s.authorized(r, "one", v.user, v.client) == nil || s.authorized(r, "one", v.user, v.client) != nil {
		t.Fatal("concurrent ticket use")
	}
	s.finishAuthorization(r, v, false)
	if s.authorized(r, "one", v.user, v.client) != v {
		t.Fatal("retry after failed save")
	}
	s.finishAuthorization(r, v, true)
	if s.authorized(r, "one", v.user, v.client) != nil {
		t.Fatal("reused ticket")
	}
	s.flows.items[key] = v
	s.flows.remove(key, v)
	if len(s.flows.items) != 0 {
		t.Fatal("failed flow retained")
	}
}
func TestAdminReset(t *testing.T) {
	s := fixture(t)
	c := client{h: New(s.db, s.vault, false)}
	c.refresh(t)
	check(t, c.call("POST", "setup", setupBody), 204)
	if e := security.SetAdmin(s.db, "replacement-123"); e != nil {
		t.Fatal(e)
	}
	check(t, c.call("GET", "profile", ""), 401)
	c.refresh(t)
	check(t, c.call("POST", "login", `{"password":"example-1234"}`), 401)
	check(t, c.call("POST", "login", `{"password":"replacement-123"}`), 204)
}

func TestAttemptLimits(t *testing.T) {
	var l attemptLimits
	for range 10 {
		if !l.allow("first") {
			t.Fatal("early limit")
		}
	}
	if l.allow("first") || !l.allow("second") {
		t.Fatal("not isolated")
	}
	for range 15 {
		l.success("second")
		if !l.allow("second") {
			t.Fatal("success counted")
		}
	}
}
