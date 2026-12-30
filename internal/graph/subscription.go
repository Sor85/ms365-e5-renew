package graph

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"time"
)

// Subscription 是租户的 E5 订阅。Error 非空时表示本次查询失败，其他字段无效。
type Subscription struct {
	SKU      string     `json:"skuPartNumber"`
	Status   string     `json:"status"`
	Created  *time.Time `json:"createdDateTime"`
	Expires  *time.Time `json:"nextLifecycleDateTime"` // 未续订时进入下一状态的时间
	Licenses int        `json:"totalLicenses"`
	Error    string     `json:"-"`
}

// products 按优先级排列，租户同时有多个订阅时开发者订阅优先。
var products = []string{"DEVELOPERPACK", "SPE_E5", "MICROSOFT_365_E5", "ENTERPRISEPREMIUM", "OFFICE_365_E5"}
var states = []string{"Enabled", "Warning", "Suspended", "LockedOut", "Deleted"}

func rank(s Subscription) (product, state int) {
	product = slices.IndexFunc(products, func(p string) bool { return strings.HasPrefix(strings.ToUpper(s.SKU), p) })
	if state = slices.Index(states, s.Status); state < 0 {
		state = len(states)
	}
	return
}

// choose 选出 E5 订阅，同类订阅中取状态最好、到期最晚的一个。
func choose(list []Subscription) *Subscription {
	list = slices.DeleteFunc(list, func(s Subscription) bool { p, _ := rank(s); return p < 0 })
	if len(list) == 0 {
		return &Subscription{Error: "租户中没有 E5 订阅"}
	}
	best := slices.MinFunc(list, func(a, b Subscription) int {
		ap, as := rank(a)
		bp, bs := rank(b)
		expires := func(s Subscription) int64 {
			if s.Expires == nil {
				return 0
			}
			return s.Expires.Unix()
		}
		return cmp.Or(cmp.Compare(ap, bp), cmp.Compare(as, bs), cmp.Compare(expires(b), expires(a)))
	})
	return &best
}

func (c Client) subscription(ctx context.Context, token string) *Subscription {
	var data struct{ Value []Subscription }
	status, result, _ := c.send(ctx, token, "https://graph.microsoft.com/v1.0/directory/subscriptions", false, &data)
	if status != 200 {
		return &Subscription{Error: result}
	}
	return choose(data.Value)
}

// sample 是演示环境的订阅，每 60 天续订一次。
func sample() *Subscription {
	const term = 60 * 24 * time.Hour
	expires := time.Now().UTC().Truncate(term).Add(term)
	created := expires.Add(-6 * term)
	return &Subscription{SKU: "DEVELOPERPACK_E5", Status: "Enabled", Created: &created, Expires: &expires, Licenses: 25}
}
