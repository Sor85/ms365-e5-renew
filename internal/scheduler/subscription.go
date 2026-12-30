package scheduler

import (
	"context"
	"database/sql"
	"fmt"
	"renew.local/server/internal/graph"
	"time"
)

const day = 24 * time.Hour

// stage 返回应提醒的档位（剩余 30、7、1 天），不需要提醒时为 0。
func stage(left time.Duration) int64 {
	if left > 0 {
		for _, days := range []int64{1, 7, 30} {
			if left <= time.Duration(days)*day {
				return days
			}
		}
	}
	return 0
}

// saveSubscription 保存查询结果。失败时保留上次结果，一小时后重试。
func saveSubscription(tx *sql.Tx, account string, s *graph.Subscription, now time.Time) error {
	if s.Error != "" {
		_, err := tx.Exec(`INSERT INTO subscriptions(account,error,next) VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET error=excluded.error,next=excluded.next`, account, s.Error, now.Add(time.Hour).Unix())
		return err
	}
	var sku, status string
	var old, checked sql.NullInt64
	var reminded int64
	err := tx.QueryRow(`SELECT sku,status,expires,checked,reminded FROM subscriptions WHERE account=?`, account).Scan(&sku, &status, &old, &checked, &reminded)
	if err != nil && err != sql.ErrNoRows {
		return err
	}
	var created, expires any
	if s.Created != nil {
		created = s.Created.UTC().Format(time.RFC3339)
	}
	renewed := false
	if s.Expires != nil {
		expires = s.Expires.Unix()
		// 到期后日期会变为下一状态的时间，只有状态正常时的延长才是续订
		renewed = s.Status == "Enabled" && old.Valid && s.Expires.After(now) && (status != "Enabled" || s.Expires.Sub(time.Unix(old.Int64, 0)) > day)
	}
	if renewed {
		reminded = stage(s.Expires.Sub(now))
	}
	next := now.Add(day)
	var licenseError any
	if s.LicenseError != "" {
		licenseError, next = s.LicenseError, now.Add(time.Hour)
	}
	_, err = tx.Exec(`INSERT INTO subscriptions(account,sku,status,created,expires,licenses,assigned,license_error,checked,next,reminded) VALUES(?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT(account) DO UPDATE SET sku=excluded.sku,status=excluded.status,created=excluded.created,expires=excluded.expires,licenses=excluded.licenses,assigned=CASE WHEN excluded.assigned IS NULL AND sku=excluded.sku THEN assigned ELSE excluded.assigned END,license_error=excluded.license_error,checked=excluded.checked,error=NULL,next=excluded.next,reminded=excluded.reminded`,
		account, s.SKU, s.Status, created, expires, s.Licenses, s.Assigned, licenseError, now.Unix(), next.Unix(), reminded)
	if err != nil || !renewed {
		return err
	}
	// 换成其他产品不计入续订次数
	if sku == s.SKU {
		var previous any
		if status == "Enabled" {
			previous = old.Int64
		}
		if _, err = tx.Exec(`INSERT INTO renewals(account,renewed,since,previous,expires) VALUES(?,?,?,?,?)`, account, now.Unix(), checked.Int64, previous, expires); err != nil {
			return err
		}
	}
	_, err = announce(tx, account, "MS365 E5 Renew 订阅已续订", "的 E5 订阅已续订，新的到期时间为 "+s.Expires.Local().Format("2006-01-02 15:04")+"。")
	return err
}

// saveStorage 保存 OneDrive 容量。失败时保留上次结果，一小时后重试。
func saveStorage(tx *sql.Tx, account string, s *graph.Storage, now time.Time) error {
	if s.Error != "" {
		_, err := tx.Exec(`UPDATE subscriptions SET storage_error=?,next=min(next,?) WHERE account=?`, s.Error, now.Add(time.Hour).Unix(), account)
		return err
	}
	_, err := tx.Exec(`UPDATE subscriptions SET storage_total=?,storage_remaining=?,storage_error=NULL WHERE account=?`, s.Total, s.Remaining, account)
	return err
}

// announce 向账号所属用户的全部渠道发送订阅通知，返回渠道数。尚未发出的旧订阅通知会被替换。
func announce(tx *sql.Tx, account, title, text string) (int64, error) {
	res, err := tx.Exec(`INSERT OR REPLACE INTO alerts(account,channel,kind,title,body,due) SELECT a.id,c.id,'subscription',?,a.username||' '||?,unixepoch() FROM accounts a JOIN channels c ON c.owner=a.owner WHERE a.id=?`, title, text, account)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// remind 在订阅到期前提醒。没有通知渠道时不记为已提醒，添加渠道后补发。
func (e Engine) remind(ctx context.Context, now time.Time) error {
	tx, err := e.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.Query(`SELECT s.account,s.expires,s.checked,s.reminded FROM subscriptions s JOIN accounts a ON a.id=s.account JOIN users u ON u.id=a.owner
 WHERE s.status='Enabled' AND s.expires>? AND s.expires<=? AND s.reminded<>1 AND u.status=1 AND EXISTS(SELECT 1 FROM channels WHERE owner=a.owner)`, now.Unix(), now.Add(30*day).Unix())
	if err != nil {
		return err
	}
	defer rows.Close()
	type item struct {
		account                    string
		expires, checked, reminded int64
	}
	var list []item
	for rows.Next() {
		var v item
		if err = rows.Scan(&v.account, &v.expires, &v.checked, &v.reminded); err != nil {
			return err
		}
		list = append(list, v)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, v := range list {
		expires := time.Unix(v.expires, 0)
		left := expires.Sub(now)
		level := stage(left)
		if v.reminded != 0 && level >= v.reminded {
			continue
		}
		text := fmt.Sprintf("的 E5 订阅剩余 %d 天，到期时间为 %s。请提前备份数据，能否续订以微软开发者后台为准。", (left+day-1)/day, expires.Format("2006-01-02 15:04"))
		if checked := time.Unix(v.checked, 0); now.Sub(checked) > 2*day {
			text += "订阅信息更新于 " + checked.Format("2006-01-02 15:04") + "，可能不是最新。"
		}
		if _, err = announce(tx, v.account, "MS365 E5 Renew 订阅即将到期", text); err != nil {
			return err
		}
		if _, err = tx.Exec(`UPDATE subscriptions SET reminded=? WHERE account=?`, level, v.account); err != nil {
			return err
		}
	}
	return tx.Commit()
}
