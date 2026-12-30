package api

import (
	"context"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"io"
	"log/slog"
	"net/http"
	"renew.local/server/internal/graph"
	"renew.local/server/internal/notify"
	"renew.local/server/web"
	"time"
)

type object = map[string]any
type server struct {
	root     context.Context
	flows    flows
	sender   notify.Sender
	db       *sql.DB
	vault    cipher.AEAD
	start    time.Time
	csrfKey  []byte
	secure   bool
	hashes   chan struct{}
	attempts attemptLimits
}

func New(db *sql.DB, vault cipher.AEAD, secure bool) http.Handler {
	return WithContext(context.Background(), db, vault, secure)
}
func WithContext(ctx context.Context, db *sql.DB, vault cipher.AEAD, secure bool) http.Handler {
	s := &server{root: ctx, sender: ConfiguredSender(), db: db, vault: vault, start: time.Now(), csrfKey: []byte(rand.Text()), secure: secure, hashes: make(chan struct{}, 2)}
	r := chi.NewRouter()
	r.Use(middleware.Recoverer)
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
			next.ServeHTTP(w, r)
		})
	})
	r.Route("/api", func(a chi.Router) {
		a.Get("/about", func(w http.ResponseWriter, r *http.Request) {
			reply(w, object{"version": "1.0.1", "startedAt": s.start, "serverTime": time.Now()})
		})
		a.Get("/session", s.session)
		a.Group(func(m chi.Router) {
			m.Use(s.verify)
			m.Post("/setup", s.authenticate)
			m.Post("/register", s.authenticate)
			m.Post("/login", s.authenticate)
			m.Post("/logout", s.logout)
			m.Group(func(p chi.Router) {
				p.Use(s.requireUser)
				s.channelRoutes(p)
				p.Post("/activate", s.activate)
				p.Delete("/profile", s.retire)
				p.Get("/profile", s.profile)
				p.Put("/profile", s.rename)
				p.Put("/profile/password", s.changePassword)
				p.Get("/accounts/permissions", func(w http.ResponseWriter, r *http.Request) {
					reply(w, object{"login": graph.Permissions(true), "noLogin": graph.Permissions(false)})
				})
				p.Post("/accounts/device", s.device)
				p.Get("/accounts/device", s.device)
				p.Get("/accounts", s.home)
				p.Post("/accounts", s.save)
				p.Get("/accounts/{id}", s.account)
				p.Put("/accounts/{id}", s.save)
				p.Delete("/accounts/{id}", s.remove)
				p.Group(func(ad chi.Router) {
					ad.Use(adminOnly)
					ad.Get("/admin/monitor", s.monitor)
					ad.Get("/admin/system", s.system)
					ad.Put("/admin/system", s.system)
					ad.Post("/admin/users/{id}/block", s.manage)
					ad.Post("/admin/users/{id}/unblock", s.manage)
					ad.Delete("/admin/users/{id}", s.manage)
					ad.Get("/admin/users", s.users)
					ad.Get("/admin/users/{id}", s.detail)
					ad.Put("/admin/users/{id}", s.rename)
					ad.Put("/admin/users/{id}/password", s.resetPassword)
					ad.Get("/admin/accounts", s.allAccounts)
				})
			})
		})
		a.NotFound(func(w http.ResponseWriter, r *http.Request) { fail(w, 404, "接口不存在") })
	})
	r.Get("/*", web.SPA().ServeHTTP)
	return r
}
func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(object{"detail": msg})
}
func problem(w http.ResponseWriter, err error) {
	slog.Error("数据库操作失败", "error", err)
	fail(w, 500, "存储服务异常")
}
func decoded(w http.ResponseWriter, r *http.Request, v any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768))
	d.DisallowUnknownFields()
	if d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		fail(w, 400, "请求内容无效")
		return false
	}
	return true
}
func changed(w http.ResponseWriter, res sql.Result, err error) bool {
	if err != nil {
		var e interface{ Code() int }
		if errors.As(err, &e) && e.Code() == 2067 {
			fail(w, 409, "名称已存在")
			return false
		}
		problem(w, err)
		return false
	}
	n, err := res.RowsAffected()
	if err != nil {
		problem(w, err)
	} else if n == 0 {
		fail(w, 404, "记录不存在")
	} else {
		w.WriteHeader(204)
		return true
	}
	return false
}
func hash(t string) []byte  { v := sha256.Sum256([]byte(t)); return v[:] }
func same(a, b []byte) bool { return subtle.ConstantTimeCompare(a, b) == 1 }
