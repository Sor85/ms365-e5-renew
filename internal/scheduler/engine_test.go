package scheduler

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"renew.local/server/internal/graph"
	"renew.local/server/internal/security"
	"renew.local/server/internal/storage"
	"renew.local/server/internal/storage/queries"
	"sync/atomic"
	"testing"
	"time"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func setup(t *testing.T) Engine {
	t.Helper()
	dir := t.TempDir()
	v, err := security.Vault(dir)
	must(t, err)
	db, err := storage.Open(dir)
	must(t, err)
	t.Cleanup(func() { db.Close() })
	_, err = db.Exec(`INSERT INTO users(id,name,quota,created) VALUES (1,'owner',5,'today'),(2,'other',5,'today')`)
	must(t, err)
	_, err = db.Exec(`INSERT INTO accounts VALUES('a',1,'demo@example.com','app',0,?,'today')`, v.Seal(nil, nil, []byte("mock"), []byte("account:a")))
	must(t, err)
	return Engine{DB: db, Vault: v, Run: graph.New(true).Run}
}
func force(t *testing.T, e Engine) {
	t.Helper()
	_, err := e.DB.Exec(`UPDATE jobs SET due=unixepoch() WHERE pause IS NULL`)
	must(t, err)
	must(t, e.jobs(t.Context()))
}
func TestPauseDeliveryAndRecovery(t *testing.T) {
	e := setup(t)
	_, err := e.DB.Exec(`UPDATE users SET admin=1,salt=X'00',digest=X'00' WHERE id=1`)
	must(t, err)
	var sent atomic.Int32
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { sent.Add(1); w.WriteHeader(204) }))
	defer mock.Close()
	for _, id := range []string{"1", "2"} {
		blob := e.Vault.Seal(nil, nil, []byte(`{"url":"`+mock.URL+`"}`), []byte("channel:"+id+":"+id+":webhook"))
		_, err := e.DB.Exec(`INSERT INTO channels(id,owner,kind,config) VALUES(?,?,'webhook',?)`, id, id, blob)
		must(t, err)
	}
	e.Run = func(context.Context, graph.Account) graph.Report {
		return graph.Report{Failed: true, Logs: []graph.Log{{API: "check", Result: "timeout"}}}
	}
	for i := 1; i <= 3; i++ {
		force(t, e)
		var paused bool
		must(t, e.DB.QueryRow(`SELECT pause IS NOT NULL AND due IS NULL FROM jobs`).Scan(&paused))
		if paused != (i == 3) {
			t.Fatal(i, paused)
		}
	}
	must(t, e.alerts(t.Context()))
	must(t, e.alerts(t.Context()))
	if sent.Load() != 1 {
		t.Fatal(sent.Load())
	}
	var n int
	must(t, e.DB.QueryRow(`SELECT sum(fail) FROM counters`).Scan(&n))
	if n != 3 {
		t.Fatal(n)
	}
	_, err = e.DB.Exec(`UPDATE settings SET installed=unixepoch()-31*86400`)
	must(t, err)
	must(t, resumePaused(t.Context(), e.DB))
	var due int64
	must(t, e.DB.QueryRow(`SELECT due FROM jobs`).Scan(&due))
	if due < time.Now().Unix()+295 {
		t.Fatal(due)
	}
	e.Run = graph.New(true).Run
	force(t, e)
	must(t, e.DB.QueryRow(`SELECT sum(requests-fail) FROM counters`).Scan(&n))
	if n < 1 {
		t.Fatal(n)
	}
}
func TestStaleResultAndDayBoundary(t *testing.T) {
	e := setup(t)
	q := queries.New(e.DB)
	rows, err := q.DueJobs(t.Context(), sql.NullInt64{Int64: time.Now().Unix() + 500, Valid: true})
	must(t, err)
	j := rows[0]
	_, err = e.DB.Exec(`UPDATE accounts SET username='new@example.org'`)
	must(t, err)
	report := graph.Report{Logs: []graph.Log{{API: "test", OK: true}}}
	now := time.Now()
	must(t, e.record(t.Context(), j, report, now))
	var n int
	must(t, e.DB.QueryRow(`SELECT count(*) FROM counters`).Scan(&n))
	if n != 0 {
		t.Fatal("stale result")
	}
	j.Generation++
	must(t, e.record(t.Context(), j, report, now.AddDate(0, 0, -1)))
	must(t, e.record(t.Context(), j, report, now))
	must(t, e.DB.QueryRow(`SELECT count(DISTINCT day) FROM counters`).Scan(&n))
	if n != 2 {
		t.Fatal(n)
	}
}

func TestPartialFailureKeepsRunning(t *testing.T) {
	e := setup(t)
	e.Run = func(context.Context, graph.Account) graph.Report {
		return graph.Report{Retry: time.Hour, Logs: []graph.Log{{API: "mail", Result: "HTTP 429"}, {API: "users", OK: true}}}
	}
	start := time.Now().Unix()
	for range 4 {
		force(t, e)
	}
	var ok bool
	must(t, e.DB.QueryRow(`SELECT pause IS NULL AND due>=? AND failures=0 FROM jobs`, start+3600).Scan(&ok))
	if !ok {
		t.Fatal("partial failure paused task")
	}
	e.Run = func(context.Context, graph.Account) graph.Report {
		return graph.Report{Pause: "错误率过高", Logs: []graph.Log{{API: "mail", Result: "HTTP 403"}}}
	}
	force(t, e)
	must(t, e.DB.QueryRow(`SELECT pause='错误率过高' AND due IS NULL FROM jobs`).Scan(&ok))
	if !ok {
		t.Fatal("task still running")
	}
}
