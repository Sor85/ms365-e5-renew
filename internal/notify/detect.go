package notify

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"net/url"
	"strconv"
	"time"
)

func (s Sender) Detect(ctx context.Context, kind string, v Values) (Values, error) {
	if s.Preview && !previewAllowed(kind, v) {
		return nil, errors.New("预览站仅允许使用本地模拟接口")
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	c := s.start(ctx)
	switch kind {
	case "telegram":
		return c.telegram(v)
	case "qq":
		return c.qq(v)
	}
	return nil, rejected
}
func (c call) telegram(v Values) (Values, error) {
	var cursor int64
	wait := 0
	for c.ctx.Err() == nil {
		b, e := c.request(v.telegram()+"getUpdates", payload{"offset": cursor, "timeout": wait, "allowed_updates": []string{"message"}}, "")
		if e != nil {
			return nil, e
		}
		var result struct {
			OK     bool
			Result []struct {
				ID      int64 `json:"update_id"`
				Message struct{ Chat struct{ ID int64 } }
			}
		}
		if json.Unmarshal(b, &result) != nil || !result.OK {
			return nil, rejected
		}
		for _, update := range result.Result {
			cursor = update.ID + 1
			if wait > 0 && update.Message.Chat.ID != 0 {
				return Values{"target": strconv.FormatInt(update.Message.Chat.ID, 10)}, nil
			}
		}
		if len(result.Result) < 100 {
			wait = 20
		}
		select {
		case <-c.ctx.Done():
			return nil, network
		case <-time.After(250 * time.Millisecond):
		}
	}
	return nil, errors.New("未收到会话消息")
}
func (c call) qq(v Values) (Values, error) {
	auth, e := c.qqAuth(v)
	if e != nil {
		return nil, e
	}
	b, e := c.request("https://api.bot.qq.com/gateway", nil, auth)
	if e != nil {
		return nil, e
	}
	var gateway struct{ URL string }
	if json.Unmarshal(b, &gateway) != nil {
		return nil, rejected
	}
	u, e := url.Parse(gateway.URL)
	if e != nil || u.Scheme != "wss" || u.Hostname() != "api.bot.qq.com" || u.User != nil {
		return nil, rejected
	}
	conn, _, e := websocket.Dial(c.ctx, gateway.URL, &websocket.DialOptions{HTTPClient: c.client})
	if e != nil {
		return nil, network
	}
	defer conn.CloseNow()
	conn.SetReadLimit(1 << 20)
	var hello struct {
		Op int
		D  struct {
			Interval int `json:"heartbeat_interval"`
		}
	}
	if wsjson.Read(c.ctx, conn, &hello) != nil || hello.Op != 10 || hello.D.Interval < 1000 {
		return nil, rejected
	}
	if wsjson.Write(c.ctx, conn, payload{"op": 2, "d": payload{"token": auth, "intents": 1 << 25, "shard": []int{0, 1}, "properties": payload{}}}) != nil {
		return nil, network
	}
	ctx, cancel := context.WithCancel(c.ctx)
	defer cancel()
	type event struct {
		Op int
		T  string
		S  *int64
		D  json.RawMessage
	}
	events := make(chan event)
	go func() {
		defer close(events)
		for {
			var ev event
			if wsjson.Read(ctx, conn, &ev) != nil {
				return
			}
			select {
			case events <- ev:
			case <-ctx.Done():
				return
			}
		}
	}()
	ticker := time.NewTicker(time.Duration(hello.D.Interval) * time.Millisecond)
	defer ticker.Stop()
	var seq *int64
	for {
		select {
		case <-ctx.Done():
			return nil, network
		case <-ticker.C:
			if wsjson.Write(ctx, conn, payload{"op": 1, "d": seq}) != nil {
				return nil, network
			}
		case ev, ok := <-events:
			if !ok || ev.Op == 9 || ev.Op == 7 {
				return nil, rejected
			}
			if ev.S != nil {
				seq = ev.S
			}
			var msg struct {
				Group  string `json:"group_openid"`
				Author struct {
					ID string `json:"user_openid"`
				}
			}
			if json.Unmarshal(ev.D, &msg) != nil {
				continue
			}
			if ev.T == "GROUP_AT_MESSAGE_CREATE" && msg.Group != "" {
				return Values{"target": msg.Group, "scope": "group"}, nil
			}
			if ev.T == "C2C_MESSAGE_CREATE" && msg.Author.ID != "" {
				return Values{"target": msg.Author.ID, "scope": "private"}, nil
			}
		}
	}
}
