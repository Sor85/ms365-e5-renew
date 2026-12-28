package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestChannels(t *testing.T) {
	t.Setenv("NOTIFY_PREVIEW", "0")
	s := fixture(t)
	h := New(s.db, s.vault, false)
	admin := client{h: h}
	admin.refresh(t)
	check(t, admin.call("POST", "setup", setupBody), 204)
	admin.refresh(t)
	_, e := s.db.Exec(`INSERT INTO users(id,name,quota,created) VALUES(2,'demo',1,'2026-01-01')`)
	if e != nil {
		t.Fatal(e)
	}
	_, e = s.db.Exec(`INSERT INTO sessions VALUES(?,?,?)`, hash("demo"), 2, time.Now().Unix()+60)
	if e != nil {
		t.Fatal(e)
	}
	c := client{h: h, cookie: &http.Cookie{Name: cookieName, Value: "demo"}}
	c.refresh(t)
	const path = "notifications"
	const body = `{"type":"telegram","settings":{"token":"123:privatekey","target":"42"}}`
	check(t, c.call("POST", path, body), 204)
	w := c.call("GET", path, "")
	var rows []struct {
		ID           string
		SavedSecrets []string
	}
	if json.Unmarshal(w.Body.Bytes(), &rows) != nil || len(rows) != 1 || len(rows[0].SavedSecrets) != 1 || strings.Contains(w.Body.String(), "privatekey") {
		t.Fatal(w.Body.String())
	}
	item := path + "/" + rows[0].ID
	check(t, c.call("PUT", item, `{"type":"telegram","settings":{"token":"","target":"43"}}`), 204)
	var b []byte
	if e = s.db.QueryRow(`SELECT config FROM channels WHERE owner=2`).Scan(&b); e != nil || strings.Contains(string(b), "privatekey") {
		t.Fatal(e)
	}
	v, e := s.openSettings(2, rows[0].ID, "telegram", b)
	if e != nil || v["token"] != "123:privatekey" {
		t.Fatal("secret not retained")
	}
	check(t, admin.call("DELETE", item, ""), 404)
	check(t, admin.call("POST", item+"/test", ""), 404)
	check(t, admin.call("PUT", item, body), 404)
	if strings.TrimSpace(admin.call("GET", path, "").Body.String()) != "[]" {
		t.Fatal("owner leak")
	}
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	defer mock.Close()
	input := `{"type":"webhook","settings":{"url":"` + mock.URL + `"}}`
	check(t, c.call("POST", path, input), 403)
	check(t, admin.call("POST", path, input), 204)
	if json.Unmarshal(admin.call("GET", path, "").Body.Bytes(), &rows) != nil || len(rows) != 1 {
		t.Fatal("missing webhook")
	}
	check(t, admin.call("POST", path+"/"+rows[0].ID+"/test", ""), 204)
	for i := 1; i < 20; i++ {
		check(t, c.call("POST", path, body), 204)
	}
	check(t, c.call("POST", path, body), 409)
	check(t, admin.call("POST", "admin/users/2/block", ""), 204)
	var count int
	if s.db.QueryRow(`SELECT count(*) FROM channels WHERE owner=2`).Scan(&count) != nil || count != 0 {
		t.Fatal(count)
	}
}
