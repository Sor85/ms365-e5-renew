package api

import (
	"strings"
	"testing"
)

func TestPasswordChangeAndReset(t *testing.T) {
	t.Setenv("ADMIN_PASSWORD", "")
	s := fixture(t)
	h := New(s.db, s.vault, false)
	pair := func(v string) string { return `"password":"` + v + `","confirmPassword":"` + v + `"}` }
	login := func(name, password string, code int) *client {
		t.Helper()
		c := &client{h: h}
		c.refresh(t)
		body := `{"password":"` + password + `"}`
		if name != "" {
			body = `{"name":"` + name + `","password":"` + password + `"}`
		}
		check(t, c.call("POST", "login", body), code)
		c.refresh(t)
		return c
	}
	admin := &client{h: h}
	admin.refresh(t)
	check(t, admin.call("POST", "setup", "{"+pair("first-pass-1")), 204)
	admin.refresh(t)
	other := login("", "first-pass-1", 204)

	const path = "profile/password"
	check(t, admin.call("PUT", path, `{"currentPassword":"wrong-pass-1",`+pair("second-pass-2")), 400)
	check(t, admin.call("PUT", path, `{"currentPassword":"first-pass-1",`+pair("short")), 400)
	check(t, admin.call("PUT", path, `{"currentPassword":"first-pass-1","password":"second-pass-2","confirmPassword":"second-pass-3"}`), 400)
	check(t, other.call("GET", "profile", ""), 200)
	check(t, admin.call("PUT", path, `{"currentPassword":"first-pass-1",`+pair("second-pass-2")), 204)
	check(t, admin.call("GET", "profile", ""), 200)
	check(t, other.call("GET", "profile", ""), 401)
	login("", "first-pass-1", 401)
	login("", "second-pass-2", 204)

	check(t, admin.call("PUT", "admin/system", `{"allowRegister":true,"defaultQuota":1,"autoResumeInterval":30}`), 204)
	member := &client{h: h}
	member.refresh(t)
	check(t, member.call("POST", "register", `{"name":"member",`+pair("member-pass-1")), 204)
	member.refresh(t)
	check(t, member.call("POST", "activate", ""), 204)
	check(t, member.call("PUT", "admin/users/1/password", "{"+pair("member-pass-2")), 403)
	check(t, admin.call("PUT", "admin/users/1/password", "{"+pair("member-pass-2")), 403)
	check(t, admin.call("PUT", "admin/users/99/password", "{"+pair("member-pass-2")), 404)
	check(t, admin.call("PUT", "admin/users/2/password", "{"+pair("member-pass-2")), 204)
	check(t, member.call("GET", "profile", ""), 401)
	login("member", "member-pass-1", 401)
	member = login("member", "member-pass-2", 204)

	t.Setenv("ADMIN_PASSWORD", "second-pass-2")
	check(t, admin.call("PUT", path, `{"currentPassword":"second-pass-2",`+pair("third-pass-3")), 409)
	if !strings.Contains(admin.call("GET", "profile", "").Body.String(), `"passwordManaged":true`) {
		t.Fatal("admin password must be reported as managed")
	}
	check(t, member.call("PUT", path, `{"currentPassword":"member-pass-2",`+pair("member-pass-3")), 204)
	for range 10 {
		check(t, member.call("PUT", path, `{"currentPassword":"wrong-pass-1",`+pair("member-pass-4")), 400)
	}
	check(t, member.call("PUT", path, `{"currentPassword":"member-pass-3",`+pair("member-pass-4")), 429)
}
