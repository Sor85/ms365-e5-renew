package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"renew.local/server/internal/graph"
	"time"
)

type counts struct {
	Request int `json:"request"`
	Success int `json:"success"`
	Fail    int `json:"fail"`
}

// subscription 是最近一次查询到的 E5 订阅，checkedAt 为空表示尚未查询成功。
type subscription struct {
	SKU      string  `json:"sku"`
	Status   string  `json:"status"`
	Created  *string `json:"createdAt"`
	Expires  any     `json:"expiresAt"`
	DaysLeft *int64  `json:"daysLeft"`
	Licenses int     `json:"licenses"`
	Checked  any     `json:"checkedAt"`
	Error    *string `json:"error"`

	Assigned     *int64  `json:"assigned"`
	LicenseError *string `json:"licenseError"`

	Renewals renewals `json:"renewals"`
}

// driveUsage 是最近一次查询到的 OneDrive 容量，单位为字节。
type driveUsage struct {
	Total     *int64  `json:"total"`
	Remaining *int64  `json:"remaining"`
	Error     *string `json:"error"`
}

func (c *counts) add(n, f int) { c.Request += n; c.Fail += f; c.Success += n - f }
func timestamp(v sql.NullInt64) any {
	if !v.Valid {
		return nil
	}
	return time.Unix(v.Int64, 0).UTC()
}

// list 返回指定用户的账号，owner 为 0 时返回全部。
func (s *server) list(owner int64) ([]object, error) {
	// 只有一个数据库连接，须在查询账号之前读完
	past, e := s.history(owner)
	if e != nil {
		return nil, e
	}
	rows, e := s.db.Query(`SELECT a.id,a.owner,a.username,a.client,a.delegated,a.created,j.due,j.pause,j.last_run,j.logs,coalesce(t.n,0),coalesce(t.f,0),s.account IS NOT NULL,coalesce(s.sku,''),coalesce(s.status,''),s.created,s.expires,coalesce(s.licenses,0),s.checked,s.error,s.assigned,s.license_error,s.storage_total,s.storage_remaining,s.storage_error FROM accounts a JOIN jobs j ON j.account=a.id LEFT JOIN subscriptions s ON s.account=a.id LEFT JOIN (SELECT account,sum(requests) n,sum(fail) f FROM counters WHERE day=? GROUP BY account)t ON t.account=a.id WHERE a.owner=? OR ?=0 ORDER BY a.created`, time.Now().Format(time.DateOnly), owner, owner)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []object{}
	for rows.Next() {
		var a account
		var next, prev sql.NullInt64
		var reason *string
		var raw string
		var last, today counts
		var logs []graph.Log
		var known bool
		var sub subscription
		var drive driveUsage
		var expires, checked sql.NullInt64
		if e = rows.Scan(&a.ID, &a.Owner, &a.Name, &a.Client, &a.Delegated, &a.Created, &next, &reason, &prev, &raw, &today.Request, &today.Fail, &known, &sub.SKU, &sub.Status, &sub.Created, &expires, &sub.Licenses, &checked, &sub.Error, &sub.Assigned, &sub.LicenseError, &drive.Total, &drive.Remaining, &drive.Error); e != nil {
			return nil, e
		}
		if e = json.Unmarshal([]byte(raw), &logs); e != nil {
			return nil, e
		}
		today.Success = today.Request - today.Fail
		for _, l := range logs {
			last.Request++
			if l.OK {
				last.Success++
			} else {
				last.Fail++
			}
		}
		status := "running"
		if reason != nil {
			status = "paused"
		}
		var plan, space any
		if known {
			sub.Expires, sub.Checked = timestamp(expires), timestamp(checked)
			if expires.Valid {
				left := max(0, (expires.Int64-time.Now().Unix()+86399)/86400)
				sub.DaysLeft = &left
			}
			// 到期后日期变为下一状态的时间，不能用于推算
			var end int64
			if sub.Status == "Enabled" {
				end = expires.Int64
			}
			sub.Renewals = summarize(past[a.ID], end)
			plan, space = sub, drive
		}
		out = append(out, object{"id": a.ID, "ownerId": a.Owner, "userName": a.Name, "clientId": a.Client, "isLogin": a.Delegated, "createdAt": a.Created, "status": status, "pausedReason": reason, "lastRunAt": timestamp(prev), "nextRunAt": timestamp(next), "today": today, "last": last, "logs": logs, "subscription": plan, "storage": space})
	}
	return out, rows.Err()
}
func (s *server) period(day string) (object, error) {
	var syncTime, elapsed, seconds float64
	var login, app, total counts
	e := s.db.QueryRow(`SELECT sync,elapsed FROM runtime WHERE day=?`, day).Scan(&syncTime, &elapsed)
	if e != nil && e != sql.ErrNoRows {
		return nil, e
	}
	rows, e := s.db.Query(`SELECT api,sum(requests),sum(fail),sum(seconds),sum(requests*delegated),sum(fail*delegated) FROM counters WHERE day=? GROUP BY api ORDER BY api`, day)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	apis := []object{}
	for rows.Next() {
		var name string
		var n, f, d, df int
		var sec float64
		if e = rows.Scan(&name, &n, &f, &sec, &d, &df); e != nil {
			return nil, e
		}
		login.add(d, df)
		app.add(n-d, f-df)
		total.add(n, f)
		seconds += sec
		apis = append(apis, object{"name": name, "request": n, "fail": f, "failPercent": 100 * float64(f) / float64(n), "averageSeconds": sec / float64(n)})
	}
	busy := syncTime + seconds
	return object{"load": 100 * busy / max(1, elapsed, busy), "syncSeconds": syncTime, "requestSeconds": seconds, "idleSeconds": max(0, elapsed-busy), "login": login, "noLogin": app, "total": total, "secondsPerApi": seconds / float64(max(1, total.Request)), "apis": apis}, rows.Err()
}
func (s *server) monitor(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	result := object{}
	for key, day := range map[string]time.Time{"today": now, "yesterday": now.AddDate(0, 0, -1)} {
		v, e := s.period(day.Format(time.DateOnly))
		if e != nil {
			problem(w, e)
			return
		}
		result[key] = v
	}
	reply(w, result)
}
