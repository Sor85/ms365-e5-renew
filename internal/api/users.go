package api

import (
	"database/sql"
	"github.com/go-chi/chi/v5"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

type user struct {
	ID      int64   `json:"id"`
	Name    string  `json:"name"`
	Status  int     `json:"status"`
	Quota   int     `json:"quota"`
	Admin   bool    `json:"isAdmin"`
	Created string  `json:"registeredAt"`
	Login   *string `json:"lastLoginAt"`
}

const userSQL = `SELECT id,name,status,quota,admin,created,last_login FROM users`

func readUser(row interface{ Scan(...any) error }) (user, error) {
	var u user
	e := row.Scan(&u.ID, &u.Name, &u.Status, &u.Quota, &u.Admin, &u.Created, &u.Login)
	return u, e
}
func (s *server) profile(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	reply(w, struct {
		user
		Managed bool `json:"passwordManaged"`
	}{u, passwordManaged(u)})
}
func (s *server) users(w http.ResponseWriter, r *http.Request) {
	rows, e := s.db.Query(userSQL + ` ORDER BY created`)
	if e != nil {
		problem(w, e)
		return
	}
	defer rows.Close()
	list := []user{}
	for rows.Next() {
		u, e := readUser(rows)
		if e != nil {
			problem(w, e)
			return
		}
		list = append(list, u)
	}
	if rows.Err() != nil {
		problem(w, rows.Err())
		return
	}
	reply(w, list)
}
func userID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, e := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if e != nil {
		fail(w, 404, "用户不存在")
	}
	return id, e == nil
}
func (s *server) detail(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	u, e := readUser(s.db.QueryRow(userSQL+` WHERE id=?`, id))
	if e == sql.ErrNoRows {
		fail(w, 404, "用户不存在")
		return
	}
	if e != nil {
		problem(w, e)
		return
	}
	a, e := s.list(u.ID)
	if e != nil {
		problem(w, e)
		return
	}
	reply(w, object{"user": u, "accounts": a})
}

func allowedName(name string, admin bool) bool {
	return validName.MatchString(name) && (admin || !strings.EqualFold(name, "admin"))
}

var validName = regexp.MustCompile(`^[A-Za-z0-9_-]{4,32}$`)

func (s *server) rename(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  string
		Quota *int
	}
	if !decoded(w, r, &in) {
		return
	}
	id := current(r).ID
	if chi.URLParam(r, "id") == "" {
		if in.Quota != nil {
			fail(w, 403, "账户设置不能修改配额")
			return
		}
	} else {
		var ok bool
		if id, ok = userID(w, r); !ok {
			return
		}
		if in.Quota == nil || *in.Quota < 1 || *in.Quota > 999 {
			fail(w, 400, "配额必须为 1 至 999")
			return
		}
	}
	if !allowedName(in.Name, id == adminID) {
		fail(w, 400, "用户名格式错误或已保留")
		return
	}
	res, e := s.db.Exec(`UPDATE users SET name=?,quota=coalesce(?,quota) WHERE id=?`, in.Name, in.Quota, id)
	changed(w, res, e)
}
