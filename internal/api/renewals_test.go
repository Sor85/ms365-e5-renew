package api

import (
	"testing"
	"time"
)

func TestSummarizeRenewals(t *testing.T) {
	const day = 86400
	now := time.Date(2027, 1, 10, 0, 0, 0, 0, time.UTC).Unix()
	// 第 i 次之前的续订，续订时剩余 left 天，距上次查询 gap 天
	past := func(i, left, gap int64) renewal {
		at := now - i*60*day
		previous := at + left*day
		return renewal{At: at, Since: at - gap*day, Previous: &previous, Expires: at + 90*day}
	}
	expires := now + 90*day

	if got := summarize(nil, expires); got.Count != 0 || got.Last != nil || got.Next != nil || got.Missing != 3 {
		t.Fatalf("%+v", got)
	}

	// 日期不确定和到期后的续订计入次数，但不用于预测
	late := past(2, 20, 1)
	late.Previous = nil
	list := []renewal{past(0, 30, 9), past(1, 28, 1), late, past(3, 26, 1)}
	got := summarize(list, expires)
	if got.Count != 4 || got.Missing != 1 || got.Next != nil || got.Last.Since == nil || got.Last.At.Unix() != now || got.Last.Previous.Unix() != now+30*day {
		t.Fatalf("%+v", got)
	}

	list = append(list, past(4, 33, 1))
	got = summarize(list, expires)
	if n := got.Next; n == nil || n.At.Unix() != expires-28*day || n.From.Unix() != expires-33*day || n.To.Unix() != expires-26*day {
		t.Fatalf("%+v", got.Next)
	}
	if got = summarize(list, 0); got.Next != nil || got.Missing != 0 {
		t.Fatalf("no forecast without expiry: %+v", got)
	}

	// 只参考最近 6 次
	list = nil
	for i := range int64(6) {
		list = append(list, past(i, 30, 1))
	}
	list = append(list, past(6, 5, 1))
	if got = summarize(list, expires); got.Next.To.Unix() != expires-30*day {
		t.Fatalf("%+v", got.Next)
	}
}
