package api

import (
	"slices"
	"time"
)

const (
	// 每天查询一次，间隔超过两天时只能确定续订发生的范围
	exactGap = 2 * 86400
	// 预测至少需要的续订次数，以及最多参考的最近次数
	minSamples, maxSamples = 3, 6
)

// renewal 是一次检测到的续订，时间为 Unix 秒。
type renewal struct {
	At, Since, Expires int64
	Previous           *int64 // 续订前的到期时间，为空表示续订时订阅已不是正常状态
}

func (r renewal) exact() bool { return r.At-r.Since <= exactGap }

// lastRenewal 是最近一次续订，since 仅在续订日期不确定时返回。
type lastRenewal struct {
	At       time.Time  `json:"at"`
	Since    *time.Time `json:"since"`
	Previous *time.Time `json:"previousExpiresAt"`
}

// forecast 是预计的下次续订时间，from 和 to 为历次续订推算出的最早和最晚时间。
type forecast struct {
	At   time.Time `json:"at"`
	From time.Time `json:"from"`
	To   time.Time `json:"to"`
}

// renewals 是续订统计，missing 是预测还缺少的续订次数。
type renewals struct {
	Count   int          `json:"count"`
	Last    *lastRenewal `json:"last"`
	Next    *forecast    `json:"next"`
	Missing int          `json:"missing"`
}

// summarize 统计续订记录，list 按时间从新到旧排列，expires 为 0 表示当前没有可用的到期时间。
// 预测取历次续订时剩余时间的中位数，从当前到期时间倒推。
func summarize(list []renewal, expires int64) renewals {
	at := func(v int64) time.Time { return time.Unix(v, 0).UTC() }
	out := renewals{Count: len(list)}
	if len(list) > 0 {
		r := list[0]
		out.Last = &lastRenewal{At: at(r.At)}
		if !r.exact() {
			since := at(r.Since)
			out.Last.Since = &since
		}
		if r.Previous != nil {
			previous := at(*r.Previous)
			out.Last.Previous = &previous
		}
	}
	var left []int64
	for _, r := range list {
		if r.exact() && r.Previous != nil && *r.Previous > r.At && len(left) < maxSamples {
			left = append(left, *r.Previous-r.At)
		}
	}
	out.Missing = max(0, minSamples-len(left))
	if out.Missing == 0 && expires > 0 {
		slices.Sort(left)
		n := len(left)
		out.Next = &forecast{At: at(expires - (left[(n-1)/2]+left[n/2])/2), From: at(expires - left[n-1]), To: at(expires - left[0])}
	}
	return out
}

// history 返回各账号的续订记录，按时间从新到旧排列，owner 为 0 时返回全部。
func (s *server) history(owner int64) (map[string][]renewal, error) {
	rows, err := s.db.Query(`SELECT r.account,r.renewed,r.since,r.previous,r.expires FROM renewals r JOIN accounts a ON a.id=r.account WHERE a.owner=? OR ?=0 ORDER BY r.renewed DESC`, owner, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string][]renewal{}
	for rows.Next() {
		var account string
		var r renewal
		if err = rows.Scan(&account, &r.At, &r.Since, &r.Previous, &r.Expires); err != nil {
			return nil, err
		}
		out[account] = append(out[account], r)
	}
	return out, rows.Err()
}
