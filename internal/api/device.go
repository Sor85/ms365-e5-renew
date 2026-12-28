package api

import (
	"context"
	"crypto/rand"
	"github.com/google/uuid"
	"net/http"
	"renew.local/server/internal/graph"
	"sync"
	"time"
)

// Device codes are bound to the current site session. Only the server holds the token cache.
type authorization struct {
	ticket, user, client string
	expiry               time.Time
	ready                chan struct{}
	data                 []byte
	cancel               context.CancelFunc
	saving               bool
}
type flows struct {
	mu    sync.Mutex
	items map[string]*authorization
}

func (f *flows) lookup(key string) *authorization {
	for k, v := range f.items {
		if time.Now().After(v.expiry) {
			v.cancel()
			delete(f.items, k)
		}
	}
	return f.items[key]
}
func (s *server) device(w http.ResponseWriter, r *http.Request) {
	if s.sender.Preview {
		fail(w, 403, "演示环境不连接 Microsoft Graph")
		return
	}
	key := s.token(cookie(r))
	f := &s.flows
	if r.Method == "GET" {
		f.mu.Lock()
		defer f.mu.Unlock()
		v := f.lookup(key)
		if v == nil {
			fail(w, 404, "授权已过期")
			return
		}
		state := "pending"
		select {
		case <-v.ready:
			state = "ready"
			if len(v.data) == 0 {
				state = "failed"
			}
		default:
		}
		reply(w, object{"status": state, "ticket": v.ticket})
		return
	}
	var in struct{ UserName, ClientID string }
	if !decoded(w, r, &in) {
		return
	}
	if uuid.Validate(in.ClientID) != nil || len(in.ClientID) != 36 || len(in.UserName) > 64 {
		fail(w, 400, "账号或客户端 ID 格式错误")
		return
	}
	if !s.limit(w, current(r), "device", 30) {
		return
	}
	f.mu.Lock()
	old := f.lookup(key)
	if len(f.items) >= 64 && old == nil {
		f.mu.Unlock()
		fail(w, 429, "正在授权的账号过多")
		return
	}
	if old != nil {
		old.cancel()
	}
	ctx, cancel := context.WithTimeout(s.root, 15*time.Minute)
	v := &authorization{ticket: rand.Text(), user: in.UserName, client: in.ClientID, expiry: time.Now().Add(15 * time.Minute), ready: make(chan struct{}), cancel: cancel}
	if f.items == nil {
		f.items = map[string]*authorization{}
	}
	f.items[key] = v
	timer := time.AfterFunc(time.Until(v.expiry), func() { f.remove(key, v) })
	v.cancel = func() { timer.Stop(); cancel() }
	f.mu.Unlock()
	code, wait, e := graph.New(false).Begin(ctx, graph.Account{User: v.user, Client: v.client})
	if e != nil {
		f.remove(key, v)
		fail(w, 502, "微软授权初始化失败，请检查租户和应用配置")
		return
	}
	go func() {
		defer cancel()
		data, err := wait(ctx)
		if err != nil || len(data) == 0 {
			f.remove(key, v)
			return
		}
		v.data = data
		close(v.ready)
	}()
	reply(w, object{"code": code, "ticket": v.ticket})
}
func (f *flows) remove(key string, v *authorization) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.items[key] == v {
		delete(f.items, key)
		v.cancel()
	}
}

// Reserve exclusively during the write; a rejected write releases the same ticket.
func (s *server) authorized(r *http.Request, ticket, user, client string) *authorization {
	key := s.token(cookie(r))
	f := &s.flows
	f.mu.Lock()
	defer f.mu.Unlock()
	v := f.lookup(key)
	if v == nil || v.saving || ticket != v.ticket || user != v.user || client != v.client {
		return nil
	}
	select {
	case <-v.ready:
		v.saving = true
		return v
	default:
		return nil
	}
}

func (s *server) finishAuthorization(r *http.Request, v *authorization, saved bool) {
	if saved {
		s.flows.remove(s.token(cookie(r)), v)
		return
	}
	s.flows.mu.Lock()
	defer s.flows.mu.Unlock()
	v.saving = false
}
