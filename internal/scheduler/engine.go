package scheduler

import (
	"context"
	"crypto/cipher"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"math/rand/v2"
	"renew.local/server/internal/graph"
	"renew.local/server/internal/notify"
	"renew.local/server/internal/storage/queries"
	"sync"
	"time"
)

type Engine struct {
	DB     *sql.DB
	Vault  cipher.AEAD
	Run    func(context.Context, graph.Account) graph.Report
	Sender notify.Sender
}

func (e Engine) Serve(ctx context.Context) {
	var workers sync.WaitGroup
	defer workers.Wait()
	for _, task := range []func(context.Context) error{e.jobs, e.alerts} {
		workers.Go(func() {
			ticker := time.NewTicker(5 * time.Second)
			defer ticker.Stop()
			for ctx.Err() == nil {
				if err := task(ctx); err != nil && ctx.Err() == nil {
					slog.Error("调度失败", "error", err)
				}
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
			}
		})
	}
}

// resumePaused 到达设定间隔后恢复已运行过的暂停账号。
func resumePaused(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`UPDATE settings SET last_resume=unixepoch() WHERE unixepoch()>=coalesce(last_resume,installed)+86400*resume_days`)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}
	if _, err = tx.Exec(`DELETE FROM alerts WHERE kind='pause'`); err != nil {
		return err
	}
	if _, err = tx.Exec(`UPDATE jobs SET generation=generation+1,failures=0,due=unixepoch()+300,pause=NULL WHERE pause IS NOT NULL AND last_run IS NOT NULL`); err != nil {
		return err
	}
	return tx.Commit()
}
func (e Engine) jobs(ctx context.Context) error {
	start := time.Now()
	if err := resumePaused(ctx, e.DB); err != nil {
		return err
	}
	rows, err := queries.New(e.DB).DueJobs(ctx, sql.NullInt64{Int64: start.Unix(), Valid: true})
	if err != nil {
		return err
	}
	syncTime := time.Since(start).Seconds()
	var wg sync.WaitGroup
	for _, j := range rows {
		wg.Go(func() {
			if err := e.execute(ctx, j); err != nil && ctx.Err() == nil {
				slog.Error("运行记录未保存", "error", err)
			}
		})
	}
	wg.Wait()
	_, err = e.DB.ExecContext(ctx, `INSERT INTO runtime VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET sync=sync+excluded.sync,elapsed=elapsed+excluded.elapsed`, start.Format(time.DateOnly), syncTime, max(5, time.Since(start).Seconds()))
	return err
}
func (e Engine) execute(ctx context.Context, j queries.DueJobsRow) error {
	raw, err := e.Vault.Open(nil, nil, j.Credential, []byte("account:"+j.Account))
	var result graph.Report
	if err != nil || len(raw) == 0 {
		result = graph.Report{Pause: "凭据不可用，需要重新授权", Logs: []graph.Log{{API: "配置检查", Result: "凭据不可用，需要重新授权"}}}
	} else {
		var check bool
		if err := e.DB.QueryRowContext(ctx, `SELECT NOT EXISTS(SELECT 1 FROM subscriptions WHERE account=? AND next>?)`, j.Account, time.Now().Unix()).Scan(&check); err != nil {
			return err
		}
		run, cancel := context.WithTimeout(ctx, 2*time.Minute)
		defer cancel()
		result = e.Run(run, graph.Account{User: j.Username, Client: j.Client, Delegated: j.Delegated != 0, Credential: raw, Subscription: check})
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return e.record(ctx, j, result, time.Now())
}
func (e Engine) record(ctx context.Context, j queries.DueJobsRow, result graph.Report, now time.Time) error {
	if len(result.Logs) == 0 {
		return errors.New("空调用记录")
	}
	logs, err := json.Marshal(result.Logs)
	if err != nil {
		return err
	}
	failures := int64(0)
	var reason any
	var next any = max(now.Unix()+1000+rand.Int64N(1001), now.Add(result.Retry).Unix())
	if result.Failed {
		failures = j.Failures + 1
		next = now.Add(time.Minute * time.Duration(failures)).Unix()
		if failures >= 3 && result.Pause == "" {
			result.Pause = result.Logs[0].API + "：" + result.Logs[0].Result
		}
	}
	if result.Pause != "" {
		reason, next = result.Pause, nil
	}
	tx, err := e.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`UPDATE jobs SET due=?,pause=?,failures=?,last_run=?,logs=? WHERE account=? AND generation=?`, next, reason, failures, now.Unix(), string(logs), j.Account, j.Generation)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}
	if len(result.Credential) > 0 {
		blob := e.Vault.Seal(nil, nil, result.Credential, []byte("account:"+j.Account))
		if _, err = tx.Exec(`UPDATE accounts SET credential=? WHERE id=?`, blob, j.Account); err != nil {
			return err
		}
	}
	if result.Subscription != nil {
		if err = saveSubscription(tx, j.Account, result.Subscription, now); err != nil {
			return err
		}
	}
	if result.Storage != nil {
		if err = saveStorage(tx, j.Account, result.Storage, now); err != nil {
			return err
		}
	}
	for _, l := range result.Logs {
		_, err = tx.Exec(`INSERT INTO counters VALUES(?,?,?,?,1,?,?) ON CONFLICT(day,account,delegated,api) DO UPDATE SET requests=requests+1,fail=fail+excluded.fail,seconds=seconds+excluded.seconds`, now.Format(time.DateOnly), j.Account, j.Delegated, l.API, !l.OK, l.Seconds)
		if err != nil {
			return err
		}
	}
	if reason != nil {
		_, err = tx.Exec(`INSERT OR IGNORE INTO alerts(account,channel,kind,due) SELECT a.id,c.id,'pause',unixepoch() FROM accounts a JOIN channels c ON c.owner=a.owner WHERE a.id=?`, j.Account)
		if err != nil {
			return err
		}
	}
	if _, err = tx.Exec(`DELETE FROM counters WHERE day<?`, now.AddDate(0, 0, -1).Format(time.DateOnly)); err != nil {
		return err
	}
	return tx.Commit()
}
func (e Engine) alerts(ctx context.Context) error {
	if err := e.remind(ctx, time.Now()); err != nil {
		return err
	}
	rows, err := queries.New(e.DB).PendingAlerts(ctx, time.Now().Unix())
	if err != nil {
		return err
	}
	var wg sync.WaitGroup
	for _, row := range rows {
		wg.Go(func() {
			if err := e.deliver(ctx, row); err != nil && ctx.Err() == nil {
				slog.Error("通知处理失败", "error", err)
			}
		})
	}
	wg.Wait()
	return nil
}
func (e Engine) deliver(ctx context.Context, row queries.PendingAlertsRow) error {
	var owner, kind, title, text, body string
	var admin bool
	var blob []byte
	var generation int64
	err := e.DB.QueryRowContext(ctx, `SELECT a.owner,c.kind,CASE q.kind WHEN 'pause' THEN 'MS365 E5 Renew 账号运行暂停' ELSE q.title END,CASE q.kind WHEN 'pause' THEN a.username||' 已暂停。原因：'||j.pause ELSE q.body END,q.body,u.admin,c.config,j.generation FROM alerts q JOIN jobs j ON j.account=q.account JOIN accounts a ON a.id=q.account JOIN users u ON u.id=a.owner JOIN channels c ON c.id=q.channel AND c.owner=a.owner WHERE q.account=? AND q.channel=? AND q.kind=? AND u.status=1 AND (q.kind<>'pause' OR j.pause IS NOT NULL)`, row.Account, row.Channel, row.Kind).Scan(&owner, &kind, &title, &text, &body, &admin, &blob, &generation)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	plain, err := e.Vault.Open(nil, nil, blob, []byte("channel:"+owner+":"+row.Channel+":"+kind))
	var settings notify.Values
	platform, ok := notify.Find(kind, admin)
	var message any = "通知渠道配置无效"
	retry := false
	if err == nil && ok && json.Unmarshal(plain, &settings) == nil {
		if v, err := platform.Validate(settings, nil, false); err == nil {
			message = nil
			if err = e.Sender.Send(ctx, kind, v, title, text); err != nil {
				message = err.Error()
				retry = notify.Retryable(err) && row.Attempt < 2
			}
		}
	}
	tx, err := e.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`UPDATE channels SET last_error=?,last_sent=? WHERE id=? AND config=? AND (?<>'pause' OR EXISTS(SELECT 1 FROM jobs WHERE account=? AND generation=?))`, message, time.Now().UTC().Format(time.RFC3339Nano), row.Channel, blob, row.Kind, row.Account, generation)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}
	if retry {
		_, err = tx.Exec(`UPDATE alerts SET attempt=attempt+1,due=unixepoch()+30*(attempt+1) WHERE account=? AND channel=? AND kind=? AND body=?`, row.Account, row.Channel, row.Kind, body)
	} else {
		_, err = tx.Exec(`DELETE FROM alerts WHERE account=? AND channel=? AND kind=? AND body=?`, row.Account, row.Channel, row.Kind, body)
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}
