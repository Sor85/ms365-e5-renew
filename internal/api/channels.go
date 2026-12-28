package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"renew.local/server/internal/notify"
)

func (s *server) channelRoutes(r chi.Router) {
	r.Get("/notifications/platforms", func(w http.ResponseWriter, r *http.Request) { reply(w, notify.Catalog(current(r).Admin)) })
	r.Get("/notifications", s.channels)
	r.Post("/notifications", s.configure)
	r.Put("/notifications/{id}", s.configure)
	r.Post("/notifications/detect", s.configure)
	r.Post("/notifications/{id}/test", s.testChannel)
	r.Delete("/notifications/{id}", func(w http.ResponseWriter, r *http.Request) {
		res, e := s.db.Exec(`DELETE FROM channels WHERE id=? AND owner=?`, chi.URLParam(r, "id"), current(r).ID)
		changed(w, res, e)
	})
}
func aad(owner int64, id, kind string) []byte {
	return []byte("channel:" + strconv.FormatInt(owner, 10) + ":" + id + ":" + kind)
}
func (s *server) openSettings(owner int64, id, kind string, blob []byte) (notify.Values, error) {
	raw, e := s.vault.Open(nil, nil, blob, aad(owner, id, kind))
	if e != nil {
		return nil, e
	}
	var v notify.Values
	e = json.Unmarshal(raw, &v)
	return v, e
}
func (s *server) channels(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	rows, e := s.db.QueryContext(r.Context(), `SELECT id,kind,config,last_sent,last_error FROM channels WHERE owner=? ORDER BY rowid`, u.ID)
	if e != nil {
		problem(w, e)
		return
	}
	defer rows.Close()
	list := []object{}
	for rows.Next() {
		var id, kind string
		var blob []byte
		var sent, msg *string
		if e = rows.Scan(&id, &kind, &blob, &sent, &msg); e != nil {
			problem(w, e)
			return
		}
		p, ok := notify.Find(kind, u.Admin)
		if !ok {
			continue
		}
		v, e := s.openSettings(u.ID, id, kind, blob)
		if e != nil {
			problem(w, e)
			return
		}
		visible := notify.Values{}
		saved := []string{}
		for _, f := range p.Fields {
			if f.Secret {
				if v[f.Key] != "" {
					saved = append(saved, f.Key)
				}
			} else {
				visible[f.Key] = v[f.Key]
			}
		}
		list = append(list, object{"id": id, "type": kind, "settings": visible, "savedSecrets": saved, "lastSentAt": sent, "lastError": msg})
	}
	if rows.Err() != nil {
		problem(w, rows.Err())
		return
	}
	reply(w, list)
}
func (s *server) loadChannel(w http.ResponseWriter, u user, id string) (string, notify.Values, []byte) {
	var kind string
	var blob []byte
	e := s.db.QueryRow(`SELECT kind,config FROM channels WHERE id=? AND owner=?`, id, u.ID).Scan(&kind, &blob)
	if e == sql.ErrNoRows {
		fail(w, 404, "渠道不存在")
		return "", nil, nil
	}
	if e != nil {
		problem(w, e)
		return "", nil, nil
	}
	v, e := s.openSettings(u.ID, id, kind, blob)
	if e != nil {
		problem(w, e)
		return "", nil, nil
	}
	return kind, v, blob
}
func (s *server) limit(w http.ResponseWriter, u user, action string, seconds int64) bool {
	if u.Admin {
		return true
	}
	now := time.Now().Unix()
	res, e := s.db.Exec(`INSERT INTO delivery_limits VALUES(?,?,?) ON CONFLICT(owner,action) DO UPDATE SET until_time=excluded.until_time WHERE until_time<=?`, u.ID, action, now+seconds, now)
	if e != nil {
		problem(w, e)
		return false
	}
	if n, _ := res.RowsAffected(); n == 0 {
		fail(w, 429, "请求过于频繁，请稍后重试")
		return false
	}
	return true
}
func (s *server) configure(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ID, Type     string
		Settings     notify.Values
		ClearSecrets []string
	}
	if !decoded(w, r, &in) {
		return
	}
	u := current(r)
	p, ok := notify.Find(in.Type, u.Admin)
	if !ok {
		fail(w, 403, "平台不可用")
		return
	}
	detect := r.URL.Path == "/api/notifications/detect"
	id := chi.URLParam(r, "id")
	if detect {
		id = in.ID
		if p.Hint == "" {
			fail(w, 400, "此平台不支持获取会话")
			return
		}
	}
	var old notify.Values
	var prev []byte
	if id != "" {
		var kind string
		kind, old, prev = s.loadChannel(w, u, id)
		if old == nil {
			return
		}
		if kind != in.Type {
			fail(w, 400, "不能修改渠道平台")
			return
		}
	}
	v, e := p.Validate(in.Settings, old, detect, in.ClearSecrets...)
	if e != nil {
		fail(w, 400, e.Error())
		return
	}
	if detect {
		if !s.limit(w, u, "detect", 60) {
			return
		}
		result, e := s.sender.Detect(r.Context(), in.Type, v)
		if e != nil {
			fail(w, 502, e.Error())
			return
		}
		reply(w, object{"settings": result, "name": nil})
		return
	}
	fresh := id == ""
	if fresh {
		id = uuid.NewString()
	}
	raw, e := json.Marshal(v)
	if e != nil {
		problem(w, e)
		return
	}
	blob := s.vault.Seal(nil, nil, raw, aad(u.ID, id, in.Type))
	if fresh {
		res, e := s.db.Exec(`INSERT INTO channels(id,owner,kind,config) SELECT ?,id,?,? FROM users WHERE id=? AND status=1 AND (SELECT count(*) FROM channels WHERE owner=users.id)<20`, id, in.Type, blob, u.ID)
		if e == nil {
			if n, _ := res.RowsAffected(); n == 0 {
				fail(w, 409, "每个用户最多添加 20 个渠道")
				return
			}
		}
		changed(w, res, e)
		return
	}
	res, e := s.db.Exec(`UPDATE channels SET config=?,last_error=NULL,last_sent=NULL WHERE id=? AND owner=? AND config=?`, blob, id, u.ID, prev)
	changed(w, res, e)
}
func (s *server) testChannel(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	id := chi.URLParam(r, "id")
	kind, v, blob := s.loadChannel(w, u, id)
	if v == nil {
		return
	}
	p, ok := notify.Find(kind, u.Admin)
	if !ok {
		fail(w, 403, "平台不可用")
		return
	}
	if _, e := p.Validate(v, nil, false); e != nil {
		fail(w, 400, e.Error())
		return
	}
	if kind == "email" {
		if !s.limit(w, u, "email", 60) {
			return
		}
	} else if !s.limit(w, u, "test", 3) {
		return
	}
	err := s.sender.Send(r.Context(), kind, v, "MS365 E5 Renew 测试通知", "运行账号 demo@example.onmicrosoft.com 的通知测试。")
	var msg any
	sent := time.Now().UTC().Format(time.RFC3339Nano)
	if err != nil {
		msg = err.Error()
	}
	_, e := s.db.Exec(`UPDATE channels SET last_error=?,last_sent=? WHERE owner=? AND id=? AND config=?`, msg, sent, u.ID, id, blob)
	if e != nil {
		problem(w, e)
		return
	}
	if err != nil {
		fail(w, 502, err.Error())
		return
	}
	w.WriteHeader(204)
}
func ConfiguredSender() notify.Sender {
	if os.Getenv("NOTIFY_PREVIEW") == "1" {
		return notify.Sender{Preview: true}
	}
	return notify.Sender{SMTP: notify.SMTP{Server: os.Getenv("SMTP_SERVER"), User: os.Getenv("SMTP_USER"), Password: os.Getenv("SMTP_PASSWORD")}}
}
