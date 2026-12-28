package api

import (
	"crypto/rand"
	"net/http"
	"os"
	"renew.local/server/internal/security"
	"strconv"
	"strings"
	"unicode/utf8"
)

func validPassword(password, confirm string) bool {
	return password == confirm && len(password) <= 1024 && utf8.RuneCountInString(strings.TrimSpace(password)) >= 8
}

// 设置 ADMIN_PASSWORD 时每次启动都会恢复为该值，因此不允许在网页修改。
func passwordManaged(u user) bool { return u.Admin && os.Getenv("ADMIN_PASSWORD") != "" }

// hashing 占用一个密码计算名额，成功时调用方负责释放。
func (s *server) hashing(w http.ResponseWriter) bool {
	select {
	case s.hashes <- struct{}{}:
		return true
	default:
		fail(w, 429, "密码处理请求过多，稍后重试")
		return false
	}
}

// changePassword 修改当前用户的密码，保留当前会话并撤销其他会话。
func (s *server) changePassword(w http.ResponseWriter, r *http.Request) {
	var in struct{ CurrentPassword, Password, ConfirmPassword string }
	if !decoded(w, r, &in) {
		return
	}
	u := current(r)
	if passwordManaged(u) {
		fail(w, 409, "管理员密码由环境变量 ADMIN_PASSWORD 管理")
		return
	}
	if !validPassword(in.Password, in.ConfirmPassword) || len(in.CurrentPassword) > 1024 {
		fail(w, 400, "密码至少 8 位，确认密码必须一致")
		return
	}
	key := "password|" + strconv.FormatInt(u.ID, 10)
	if !s.attempts.allow(key) {
		fail(w, 429, "尝试次数过多，一分钟后重试")
		return
	}
	if !s.hashing(w) {
		return
	}
	defer func() { <-s.hashes }()
	var salt, digest []byte
	if e := s.db.QueryRow(`SELECT salt,digest FROM users WHERE id=?`, u.ID).Scan(&salt, &digest); e != nil {
		problem(w, e)
		return
	}
	if !same(digest, security.Digest(in.CurrentPassword, salt)) {
		fail(w, 400, "当前密码错误")
		return
	}
	s.attempts.success(key)
	s.setPassword(w, u.ID, in.Password, digest, hash(cookie(r)))
}

// resetPassword 由管理员为普通用户设置新密码，撤销该用户的全部会话。
func (s *server) resetPassword(w http.ResponseWriter, r *http.Request) {
	var in struct{ Password, ConfirmPassword string }
	if !decoded(w, r, &in) {
		return
	}
	id, ok := userID(w, r)
	if !ok {
		return
	}
	if id == adminID {
		fail(w, 403, "管理员密码在账户设置中修改")
		return
	}
	if !validPassword(in.Password, in.ConfirmPassword) {
		fail(w, 400, "密码至少 8 位，确认密码必须一致")
		return
	}
	if !s.hashing(w) {
		return
	}
	defer func() { <-s.hashes }()
	s.setPassword(w, id, in.Password, nil, nil)
}

// setPassword 写入新密码并撤销 keep 以外的会话。previous 不为空时，仅在密码未被其他请求修改时写入。
func (s *server) setPassword(w http.ResponseWriter, id int64, password string, previous, keep []byte) {
	salt := make([]byte, 16)
	rand.Read(salt)
	digest := security.Digest(password, salt)
	tx, e := s.db.Begin()
	if e != nil {
		problem(w, e)
		return
	}
	defer tx.Rollback()
	res, e := tx.Exec(`UPDATE users SET salt=?,digest=? WHERE id=? AND (? IS NULL OR digest=?)`, salt, digest, id, previous, previous)
	if e != nil {
		problem(w, e)
		return
	}
	if n, _ := res.RowsAffected(); n != 1 {
		if previous != nil {
			fail(w, 409, "密码已被修改，重新登录后再试")
		} else {
			fail(w, 404, "用户不存在")
		}
		return
	}
	if _, e = tx.Exec(`DELETE FROM sessions WHERE user_id=? AND (? IS NULL OR hash<>?)`, id, keep, keep); e == nil {
		e = tx.Commit()
	}
	if e != nil {
		problem(w, e)
		return
	}
	w.WriteHeader(204)
}
