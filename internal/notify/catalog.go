package notify

import (
	"errors"
	"net/mail"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

type Values map[string]string
type Field struct {
	Key      string   `json:"key"`
	Label    string   `json:"label"`
	Required bool     `json:"required"`
	Secret   bool     `json:"secret"`
	Options  []Values `json:"options"`
	Admin    bool     `json:"-"`
}
type Platform struct {
	Type   string  `json:"type"`
	Name   string  `json:"name"`
	Fields []Field `json:"fields"`
	Hint   string  `json:"detectHint,omitempty"`
}

func field(k, l string) Field  { return Field{Key: k, Label: l, Required: true} }
func optional(f Field) Field   { f.Required = false; return f }
func admin(f Field) Field      { f.Admin = true; return f }
func secret(k, l string) Field { f := field(k, l); f.Secret = true; return f }
func platform(t, n string, f ...Field) Platform {
	p := Platform{Type: t, Name: n, Fields: append(f, optional(field("note", "备注")))}
	if t == "telegram" || t == "qq" {
		p.Hint = "开始获取后，60 秒内发送给机器人的新消息用于识别会话。"
	}
	return p
}

var (
	scope     = Field{Key: "scope", Label: "接收方式", Required: true, Options: []Values{{"value": "private", "label": "单聊"}, {"value": "group", "label": "群聊"}}}
	endpoint  = admin(optional(field("server", "API 地址")))
	hook      = secret("url", "Webhook 地址")
	token     = secret("token", "Token")
	target    = field("target", "会话 ID")
	signature = optional(secret("sign", "签名密钥"))
	catalog   = []Platform{
		platform("email", "邮件", field("target", "收件邮箱"), admin(optional(field("server", "SMTP 服务器（主机:端口）"))), admin(optional(field("user", "发件邮箱"))), admin(optional(secret("password", "邮箱授权码")))),
		platform("telegram", "Telegram", secret("token", "Bot Token"), target, endpoint),
		platform("qq", "QQ 官方机器人", field("appId", "AppID"), secret("secret", "AppSecret"), scope, target),
		platform("onebot", "OneBot（QQ）", field("server", "HTTP 接口地址"), optional(token), scope, field("target", "QQ 号或群号")),
		platform("wecom", "企业微信群机器人", hook), platform("wecomapp", "企业微信应用", field("corpId", "企业 ID"), field("agentId", "AgentId"), secret("secret", "Secret"), field("target", "成员 ID（多人用 | 分隔）")),
		platform("dingtalk", "钉钉群机器人", hook, signature), platform("feishu", "飞书 / Lark 群机器人", hook, signature),
		platform("serverchan", "Server酱", secret("token", "SendKey")), platform("pushplus", "PushPlus", token, optional(field("target", "群组编码"))),
		platform("wxpusher", "WxPusher", secret("token", "appToken"), field("target", "UID 或数字主题 ID")),
		platform("bark", "Bark", secret("token", "设备 Key"), endpoint), platform("pushdeer", "PushDeer", secret("token", "PushKey"), endpoint),
		platform("discord", "Discord", hook), platform("slack", "Slack", hook), platform("teams", "Microsoft Teams", hook),
		platform("ntfy", "ntfy", secret("topic", "主题名"), optional(token), endpoint), platform("gotify", "Gotify", field("server", "服务器地址"), token),
		platform("pushover", "Pushover", secret("user", "User Key"), secret("token", "API Token")), platform("webhook", "自定义 Webhook", hook, optional(secret("token", "Bearer Token"))),
	}
)

func Catalog(isAdmin bool) []Platform {
	var out []Platform
	for _, p := range catalog {
		if !isAdmin && (p.Type == "onebot" || p.Type == "gotify" || p.Type == "webhook") {
			continue
		}
		var fields []Field
		for _, f := range p.Fields {
			if !f.Admin || isAdmin {
				fields = append(fields, f)
			}
		}
		p.Fields = fields
		out = append(out, p)
	}
	return out
}
func Find(kind string, isAdmin bool) (Platform, bool) {
	for _, p := range Catalog(isAdmin) {
		if p.Type == kind {
			return p, true
		}
	}
	return Platform{}, false
}

var hooks = map[string]*regexp.Regexp{
	"wecom":    regexp.MustCompile(`^https://qyapi\.weixin\.qq\.com/cgi-bin/webhook/send\?key=[\w-]+$`),
	"dingtalk": regexp.MustCompile(`^https://oapi\.dingtalk\.com/robot/send\?access_token=[\w-]+$`),
	"feishu":   regexp.MustCompile(`^https://open\.(feishu\.cn|larksuite\.com)/open-apis/bot/v2/hook/[\w-]+$`),
	"discord":  regexp.MustCompile(`^https://(discord|discordapp)\.com/api/webhooks/\d+/[\w.-]+$`),
	"slack":    regexp.MustCompile(`^https://hooks\.slack\.com/services/[\w-]+/[\w-]+/[\w-]+$`),
	"teams":    regexp.MustCompile(`^https://[a-zA-Z0-9.-]+\.(logic\.azure\.com|environment\.api\.powerplatform\.com)/(powerautomate/automations/direct/)?workflows/[\w-]+/triggers/[^/?]+/paths/invoke\?[^#]+$`),
}

func email(v string) bool {
	a, e := mail.ParseAddress(v)
	return e == nil && a.Address == v && !strings.ContainsAny(v, "\r\n")
}
func number(v string) bool { n, e := strconv.ParseInt(v, 10, 64); return e == nil && n > 0 }
func (p Platform) Validate(input, old Values, detect bool, clear ...string) (Values, error) {
	v := Values{}
	cleared := map[string]bool{}
	for _, key := range clear {
		for _, f := range p.Fields {
			if key == f.Key && f.Secret && !f.Required && strings.TrimSpace(input[key]) == "" {
				cleared[key] = true
			}
		}
		if !cleared[key] {
			return nil, errors.New("只能清除未填写的可选密钥")
		}
	}
	for _, f := range p.Fields {
		x := strings.TrimSpace(input[f.Key])
		if f.Secret && x == "" && !cleared[f.Key] {
			x = old[f.Key]
		}
		if f.Required && x == "" && !(detect && f.Key == "target") {
			return nil, errors.New(f.Label + "不能为空")
		}
		if len(x) > 4096 || strings.ContainsAny(x, "\r\n\x00") {
			return nil, errors.New(f.Label + "格式无效")
		}
		if f.Key == "scope" && x != "private" && x != "group" {
			return nil, errors.New("接收方式无效")
		}
		v[f.Key] = x
	}
	if old != nil {
		changed := v["server"] != old["server"] || v["url"] != old["url"] || v["appId"] != old["appId"] || v["corpId"] != old["corpId"] || v["agentId"] != old["agentId"] || v["user"] != old["user"]
		if changed {
			for _, f := range p.Fields {
				if f.Secret && v[f.Key] != "" && strings.TrimSpace(input[f.Key]) == "" {
					return nil, errors.New("服务地址或身份已变更，需重新填写或清除：" + f.Label)
				}
			}
		}
	}
	for k := range input {
		if _, ok := v[k]; !ok {
			return nil, errors.New("包含不允许的字段")
		}
	}
	bad := errors.New("平台地址或参数格式无效")
	if pattern := hooks[p.Type]; pattern != nil && !pattern.MatchString(v["url"]) {
		return nil, bad
	}
	if p.Type != "email" {
		for _, k := range []string{"server", "url"} {
			if x := v[k]; x != "" {
				u, e := url.Parse(x)
				if e != nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" || (u.Scheme != "https" && u.Scheme != "http") || k == "server" && u.RawQuery != "" {
					return nil, bad
				}
			}
		}
	}
	match := func(k, re string) bool { ok, _ := regexp.MatchString(re, v[k]); return ok }
	switch p.Type {
	case "email":
		if !email(v["target"]) {
			return nil, bad
		}
		if v["server"]+v["user"]+v["password"] != "" && (v["server"] == "" || !email(v["user"]) || v["password"] == "") {
			return nil, errors.New("自定义 SMTP 需要同时配置服务器、发件邮箱和授权码")
		}
	case "telegram":
		if !match("token", `^\d+:[\w-]+$`) {
			return nil, bad
		}
	case "qq":
		if !number(v["appId"]) || !detect && !match("target", `^[\w-]+$`) {
			return nil, bad
		}
	case "onebot":
		if !number(v["target"]) {
			return nil, bad
		}
	case "wecomapp":
		if !number(v["agentId"]) {
			return nil, bad
		}
	case "serverchan":
		if !match("token", `^(sctp\d+t|SCT|SCU)[\w-]+$`) {
			return nil, bad
		}
	case "wxpusher":
		if !number(v["target"]) && !match("target", `^UID_[\w-]+$`) {
			return nil, bad
		}
	case "ntfy":
		if !match("topic", `^[\w-]{1,64}$`) {
			return nil, bad
		}
	}
	return v, nil
}
