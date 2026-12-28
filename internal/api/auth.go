package api

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"net"
	"net/http"
	"renew.local/server/internal/security"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const adminID int64 = 1
const cookieName = "renew_go_session"

type identityKey struct{}

func current(r *http.Request) user { return r.Context().Value(identityKey{}).(user) }
func cookie(r *http.Request) string {
	if c, e := r.Cookie(cookieName); e == nil {
		return c.Value
	}
	return ""
}
func (s *server) setCookie(w http.ResponseWriter, t string, ttl int) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: t, MaxAge: ttl, Path: "/", HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteLaxMode})
}
func (s *server) token(t string) string {
	h := hmac.New(sha256.New, s.csrfKey)
	h.Write([]byte(t))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}
func (s *server) verify(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" && (cookie(r) == "" || !same([]byte(s.token(cookie(r))), []byte(r.Header.Get("RequestVerificationToken")))) {
			fail(w, 403, "请求令牌无效")
			return
		}
		next.ServeHTTP(w, r)
	})
}
func (s *server) lookup(r *http.Request) (user, error) {
	return readUser(s.db.QueryRow(userSQL+` WHERE status IN (0,1) AND id=(SELECT user_id FROM sessions WHERE hash=? AND expires>?)`, hash(cookie(r)), time.Now().Unix()))
}
func (s *server) session(w http.ResponseWriter, r *http.Request) {
	t := cookie(r)
	if t == "" {
		t = rand.Text()
		s.setCookie(w, t, 0)
	}
	var setup bool
	if e := s.db.QueryRow(`SELECT NOT EXISTS(SELECT 1 FROM users WHERE admin=1)`).Scan(&setup); e != nil {
		problem(w, e)
		return
	}
	var who any
	u, e := s.lookup(r)
	if e == nil {
		who = u
	} else if e != sql.ErrNoRows {
		problem(w, e)
		return
	}
	cfg, e := s.settings()
	if e != nil {
		problem(w, e)
		return
	}
	reply(w, object{"setupRequired": setup, "minPasswordLength": 8, "token": s.token(t), "allowRegister": cfg.Allow && !setup, "user": who})
}
func (s *server) requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, e := s.lookup(r)
		if e == sql.ErrNoRows {
			fail(w, 401, "需要登录")
			return
		}
		if e != nil {
			problem(w, e)
			return
		}
		if u.Status != 1 && r.URL.Path != "/api/activate" {
			fail(w, 403, "账户尚未激活")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), identityKey{}, u)))
	})
}
func adminOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !current(r).Admin {
			fail(w, 403, "需要管理员权限")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Independent failure windows; hashes still bounds global Argon2 memory use.
type attemptLimits struct {
	mu     sync.Mutex
	counts map[string]*int
}

func (l *attemptLimits) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.counts == nil {
		l.counts = make(map[string]*int)
	}
	count := l.counts[key]
	if count == nil {
		count = new(int)
		l.counts[key] = count
		time.AfterFunc(time.Minute, func() {
			l.mu.Lock()
			defer l.mu.Unlock()
			if l.counts[key] == count {
				delete(l.counts, key)
			}
		})
	}
	if *count >= 10 {
		return false
	}
	*count++
	return true
}
func (l *attemptLimits) success(key string) { l.mu.Lock(); defer l.mu.Unlock(); delete(l.counts, key) }
func (s *server) authenticate(w http.ResponseWriter, r *http.Request) {
	var in struct{ Name, Password, ConfirmPassword string }
	if !decoded(w, r, &in) {
		return
	}
	setup := r.URL.Path == "/api/setup"
	register := r.URL.Path == "/api/register"
	id := adminID
	if register {
		if !allowedName(in.Name, false) {
			fail(w, 400, "用户名格式错误或已保留")
			return
		}
		cfg, e := s.settings()
		if e != nil {
			problem(w, e)
			return
		}
		if !cfg.Allow {
			fail(w, 403, "本站暂未开放注册")
			return
		}
	}
	if len(in.Password) > 1024 || utf8.RuneCountInString(strings.TrimSpace(in.Password)) < 8 || (setup || register) && in.Password != in.ConfirmPassword {
		fail(w, 400, "密码至少 8 位，确认密码必须一致")
		return
	}
	select {
	case s.hashes <- struct{}{}:
		defer func() { <-s.hashes }()
	default:
		fail(w, 429, "登录请求过多")
		return
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	name := strings.ToLower(in.Name)
	if setup {
		name = ""
	} else if name != "" && !validName.MatchString(name) {
		name = "<invalid>"
	}
	key := r.URL.Path + "|" + host + "|" + name
	if !s.attempts.allow(key) {
		fail(w, 429, "登录尝试过多，一分钟后重试")
		return
	}
	var salt, digest []byte
	if setup || register {
		salt = make([]byte, 16)
		rand.Read(salt)
		digest = security.Digest(in.Password, salt)
	} else {
		var e error
		if in.Name == "" {
			e = s.db.QueryRow(`SELECT salt,digest FROM users WHERE id=? AND admin=1 AND status=1`, adminID).Scan(&salt, &digest)
		} else {
			e = s.db.QueryRow(`SELECT id,salt,digest FROM users WHERE name=? AND admin=0 AND status IN (0,1)`, in.Name).Scan(&id, &salt, &digest)
		}
		if e != nil && e != sql.ErrNoRows {
			problem(w, e)
			return
		}
		candidate := security.Digest(in.Password, salt)
		if e != nil || !same(digest, candidate) {
			fail(w, 401, "登录失败")
			return
		}
	}
	tx, e := s.db.BeginTx(r.Context(), nil)
	if e != nil {
		problem(w, e)
		return
	}
	defer tx.Rollback()
	now := time.Now().UTC()
	stamp := now.Format(time.RFC3339Nano)
	if setup {
		res, err := tx.Exec(`INSERT INTO users(id,name,admin,quota,created,salt,digest) VALUES(?, 'admin',1,999,?,?,?) ON CONFLICT DO NOTHING`, adminID, stamp, salt, digest)
		if err != nil {
			problem(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n != 1 {
			fail(w, 409, "管理员已初始化")
			return
		}
	}
	if register {
		res, err := tx.Exec(`INSERT INTO users(name,quota,status,created,salt,digest)
 SELECT ?,default_quota,0,?,?,? FROM settings WHERE allow_register=1 AND EXISTS(SELECT 1 FROM users WHERE admin=1)
 ON CONFLICT(name) DO NOTHING`, in.Name, stamp, salt, digest)
		if err != nil {
			problem(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n != 1 {
			fail(w, 409, "用户名已存在或注册已关闭")
			return
		}
		if id, err = res.LastInsertId(); err != nil {
			problem(w, err)
			return
		}
	}
	s.attempts.success(key)
	s.issue(w, r, tx, id, now)
}
func (s *server) issue(w http.ResponseWriter, r *http.Request, tx *sql.Tx, id int64, now time.Time) {
	var e error
	stamp := now.Format(time.RFC3339Nano)
	t := rand.Text()
	const ttl = 12 * 3600
	res, e := tx.Exec(`UPDATE users SET last_login=? WHERE id=? AND status IN (0,1)`, stamp, id)
	if e == nil {
		if n, _ := res.RowsAffected(); n != 1 {
			fail(w, 401, "登录失败")
			return
		}
		_, e = tx.Exec(`DELETE FROM sessions WHERE expires<=? OR hash=?`, now.Unix(), hash(cookie(r)))
	}
	if e == nil {
		_, e = tx.Exec(`INSERT INTO sessions VALUES(?,?,?)`, hash(t), id, now.Unix()+ttl)
	}
	if e == nil {
		e = tx.Commit()
	}
	if e != nil {
		problem(w, e)
		return
	}
	s.setCookie(w, t, ttl)

	w.WriteHeader(204)
}
func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	if _, e := s.db.Exec(`DELETE FROM sessions WHERE hash=?`, hash(cookie(r))); e != nil {
		problem(w, e)
		return
	}
	s.setCookie(w, "", -1)
	w.WriteHeader(204)
}
