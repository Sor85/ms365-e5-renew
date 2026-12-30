package scheduler

import (
	"net/http"
	"net/http/httptest"
	"renew.local/server/internal/graph"
	"strings"
	"testing"
	"time"
)

func TestSubscriptionReminders(t *testing.T) {
	e := setup(t)
	now := time.Now().Truncate(time.Second)
	save := func(s graph.Subscription) {
		t.Helper()
		tx, err := e.DB.Begin()
		must(t, err)
		must(t, saveSubscription(tx, "a", &s, now))
		must(t, tx.Commit())
	}
	// pending 返回并清空待发送的订阅通知
	pending := func() string {
		t.Helper()
		must(t, e.remind(t.Context(), now))
		var out string
		must(t, e.DB.QueryRow(`SELECT coalesce(group_concat(title||body),'') FROM alerts WHERE kind='subscription'`).Scan(&out))
		_, err := e.DB.Exec(`DELETE FROM alerts`)
		must(t, err)
		return out
	}
	expect := func(want string) {
		t.Helper()
		if got := pending(); (want == "") != (got == "") || !strings.Contains(got, want) {
			t.Fatalf("want %q, got %q", want, got)
		}
	}
	at := func(days int) *time.Time { v := now.Add(time.Duration(days) * day); return &v }

	save(graph.Subscription{SKU: "DEVELOPERPACK_E5", Status: "Enabled", Expires: at(20), Licenses: 25})
	expect("") // 没有通知渠道时不记为已提醒
	_, err := e.DB.Exec(`INSERT INTO channels(id,owner,kind,config) VALUES('c',1,'webhook',X'00')`)
	must(t, err)
	expect("demo@example.com 的 E5 订阅剩余 20 天")
	expect("")
	expires := *at(20)
	now = now.Add(14 * day)
	expect("可能不是最新")
	save(graph.Subscription{Status: "Enabled", Expires: &expires})
	expect("")
	now = now.Add(5*day + time.Hour)
	expect("剩余 1 天")
	expect("")

	// 查询失败保留上次结果
	save(graph.Subscription{Error: "HTTP 403"})
	var ok bool
	must(t, e.DB.QueryRow(`SELECT error='HTTP 403' AND expires=? AND status='Enabled' FROM subscriptions`, expires.Unix()).Scan(&ok))
	if !ok {
		t.Fatal("last result lost")
	}
	expect("")

	// 到期后日期变为下一状态的时间，不是续订
	now = now.Add(2 * day)
	save(graph.Subscription{Status: "Warning", Expires: at(30)})
	expect("")
	save(graph.Subscription{Status: "Enabled", Expires: at(60)})
	expect("订阅已续订")
	// 到期后的续订没有续订前的到期时间，日期未延长时不重复记录
	save(graph.Subscription{Status: "Enabled", Expires: at(60)})
	renewals := func(want string) {
		t.Helper()
		var got string
		must(t, e.DB.QueryRow(`SELECT coalesce(group_concat(v,';'),'') FROM (SELECT ((renewed-since)/86400)||','||coalesce((previous-renewed)/86400,'')||','||((expires-renewed)/86400) v FROM renewals ORDER BY renewed)`).Scan(&got))
		if got != want {
			t.Fatalf("want %q, got %q", want, got)
		}
	}
	renewals("0,,60")
	now = now.Add(31 * day)
	expect("剩余 29 天")
	save(graph.Subscription{Status: "Enabled", Expires: at(90)})
	expect("订阅已续订")
	renewals("0,,60;31,29,90")
	// 换成其他产品会通知，但不计入续订次数
	save(graph.Subscription{SKU: "SPE_E5", Status: "Enabled", Expires: at(365)})
	expect("订阅已续订")
	renewals("0,,60;31,29,90")

	_, err = e.DB.Exec(`UPDATE accounts SET client='new'`)
	must(t, err)
	must(t, e.DB.QueryRow(`SELECT next=0 FROM subscriptions`).Scan(&ok))
	if !ok {
		t.Fatal("edit must refresh subscription")
	}
	_, err = e.DB.Exec(`UPDATE accounts SET username='new@example.org'`)
	must(t, err)
	var n int
	must(t, e.DB.QueryRow(`SELECT count(*) FROM subscriptions`).Scan(&n))
	if n != 0 {
		t.Fatal("subscription belongs to previous account")
	}
	renewals("")
}

func TestUsageKeepsLastResult(t *testing.T) {
	e := setup(t)
	now := time.Now()
	save := func(s graph.Subscription, d graph.Storage) {
		t.Helper()
		tx, err := e.DB.Begin()
		must(t, err)
		must(t, saveSubscription(tx, "a", &s, now))
		must(t, saveStorage(tx, "a", &d, now))
		must(t, tx.Commit())
	}
	check := func(query string, args ...any) {
		t.Helper()
		var ok bool
		must(t, e.DB.QueryRow(`SELECT `+query+` FROM subscriptions`, args...).Scan(&ok))
		if !ok {
			t.Fatal(query)
		}
	}
	assigned := 14
	save(graph.Subscription{SKU: "E5", Status: "Enabled", Licenses: 25, Assigned: &assigned}, graph.Storage{Total: 100, Remaining: 40})
	check(`assigned=14 AND storage_total=100 AND storage_remaining=40 AND next=?`, now.Add(day).Unix())
	save(graph.Subscription{SKU: "E5", Status: "Enabled", Licenses: 25, LicenseError: "HTTP 403"}, graph.Storage{Error: "HTTP 404"})
	check(`assigned=14 AND license_error='HTTP 403' AND storage_remaining=40 AND storage_error='HTTP 404' AND error IS NULL AND next=?`, now.Add(time.Hour).Unix())
	// 订阅查询失败不影响容量更新
	save(graph.Subscription{Error: "HTTP 500"}, graph.Storage{Total: 100, Remaining: 30})
	check(`assigned=14 AND storage_remaining=30 AND storage_error IS NULL AND error='HTTP 500'`)
	// 换成其他产品后，旧的用量不再适用
	save(graph.Subscription{SKU: "OTHER", Status: "Enabled", LicenseError: "HTTP 403"}, graph.Storage{Total: 100, Remaining: 30})
	check(`assigned IS NULL`)
}

func TestSubscriptionDelivery(t *testing.T) {
	e := setup(t)
	_, err := e.DB.Exec(`UPDATE users SET admin=1,salt=X'00',digest=X'00' WHERE id=1`)
	must(t, err)
	var got []string
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b := new(strings.Builder)
		_ = r.Write(b)
		got = append(got, b.String())
		w.WriteHeader(204)
	}))
	defer mock.Close()
	_, err = e.DB.Exec(`INSERT INTO channels(id,owner,kind,config) VALUES('1',1,'webhook',?)`, e.Vault.Seal(nil, nil, []byte(`{"url":"`+mock.URL+`"}`), []byte("channel:1:1:webhook")))
	must(t, err)
	// 演示客户端每天查询一次
	force(t, e)
	var checked, next int64
	must(t, e.DB.QueryRow(`SELECT checked,next FROM subscriptions WHERE sku='DEVELOPERPACK_E5' AND error IS NULL`).Scan(&checked, &next))
	if next != checked+86400 {
		t.Fatal(checked, next)
	}
	_, err = e.DB.Exec(`UPDATE subscriptions SET checked=1,expires=unixepoch()+86400*5`)
	must(t, err)
	force(t, e)
	must(t, e.DB.QueryRow(`SELECT checked FROM subscriptions`).Scan(&checked))
	if checked != 1 {
		t.Fatal("queried again before next check")
	}
	// 暂停通知和订阅通知互不覆盖
	_, err = e.DB.Exec(`UPDATE jobs SET pause='停止'; INSERT INTO alerts(account,channel,kind,due) VALUES('a','1','pause',0)`)
	must(t, err)
	must(t, e.alerts(t.Context()))
	must(t, e.alerts(t.Context()))
	all := strings.Join(got, "\n")
	if len(got) != 2 || !strings.Contains(all, "已暂停。原因：停止") || !strings.Contains(all, "剩余 5 天") {
		t.Fatal(len(got), all)
	}
}
