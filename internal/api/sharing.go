package api

import (
	"database/sql"
	"net/http"
	"strings"
)

type settings struct {
	Allow  bool   `json:"allowRegister"`
	Notice string `json:"notice"`
	Quota  int    `json:"defaultQuota"`
	Days   int    `json:"autoResumeInterval"`
}

func (s *server) settings() (settings, error) {
	var v settings
	err := s.db.QueryRow(`SELECT allow_register,notice,default_quota,resume_days FROM settings`).Scan(&v.Allow, &v.Notice, &v.Quota, &v.Days)
	return v, err
}
func (s *server) system(w http.ResponseWriter, r *http.Request) {
	if r.Method == "GET" {
		v, e := s.settings()
		if e != nil {
			problem(w, e)
			return
		}
		reply(w, v)
		return
	}
	var v settings
	if !decoded(w, r, &v) {
		return
	}
	if v.Quota < 1 || v.Quota > 999 || v.Days < 30 || v.Days > 999 || len(v.Notice) > 16000 {
		fail(w, 400, "系统设置超出允许范围")
		return
	}
	res, e := s.db.Exec(`UPDATE settings SET allow_register=?,notice=?,default_quota=?,resume_days=? WHERE singleton=1`, v.Allow, v.Notice, v.Quota, v.Days)
	changed(w, res, e)
}
func (s *server) activate(w http.ResponseWriter, r *http.Request) {
	res, e := s.db.Exec(`UPDATE users SET status=1 WHERE id=? AND status=0 AND admin=0`, current(r).ID)
	changed(w, res, e)
}
func (s *server) manage(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	var res sql.Result
	var e error
	switch {
	case r.Method == http.MethodDelete:
		res, e = s.db.Exec(`DELETE FROM users WHERE id=? AND admin=0`, id)
	case strings.HasSuffix(r.URL.Path, "/unblock"):
		res, e = s.db.Exec(`UPDATE users SET status=0 WHERE id=? AND admin=0 AND status=-1`, id)
	default:
		res, e = s.db.Exec(`UPDATE users SET status=-1 WHERE id=? AND admin=0 AND status IN (0,1)`, id)
	}
	changed(w, res, e)
}
func (s *server) retire(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	if u.Admin {
		fail(w, 403, "管理员不能注销")
		return
	}
	res, e := s.db.Exec(`DELETE FROM users WHERE id=? AND status=1 AND admin=0`, u.ID)
	if e == nil {
		s.setCookie(w, "", -1)
	}
	changed(w, res, e)
}
