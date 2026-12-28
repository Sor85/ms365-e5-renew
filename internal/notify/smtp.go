package notify

import (
	"context"
	"crypto/tls"
	"errors"
	"mime"
	"net"
	"net/smtp"
	"strings"
	"time"
)

type SMTP struct{ Server, User, Password string }

func (cfg SMTP) send(ctx context.Context, v Values, title, body string) error {
	if v["server"] != "" {
		cfg = SMTP{v["server"], v["user"], v["password"]}
	}
	if cfg.Server == "" || !email(cfg.User) || cfg.Password == "" {
		return errors.New("未配置完整的 SMTP 发件信息")
	}
	addr := cfg.Server
	if !strings.Contains(addr, ":") {
		addr += ":587"
	}
	host, port, e := net.SplitHostPort(addr)
	if e != nil {
		return errors.New("SMTP 地址格式错误")
	}
	conn, e := (&net.Dialer{}).DialContext(ctx, "tcp", addr)
	if e != nil {
		return network
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	conn.SetDeadline(time.Now().Add(15 * time.Second))
	config := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	var stream net.Conn = conn
	if port == "465" {
		stream = tls.Client(conn, config)
	}
	c, e := smtp.NewClient(stream, host)
	if e != nil {
		return network
	}
	defer c.Close()
	if port != "465" && c.StartTLS(config) != nil {
		return errors.New("SMTP 安全连接失败")
	}
	if c.Auth(smtp.PlainAuth("", cfg.User, cfg.Password, host)) != nil {
		return errors.New("SMTP 登录失败")
	}
	if c.Mail(cfg.User) != nil || c.Rcpt(v["target"]) != nil {
		return rejected
	}
	w, e := c.Data()
	if e != nil {
		return rejected
	}
	msg := "From: MS365 E5 Renew <" + cfg.User + ">\r\nTo: " + v["target"] + "\r\nSubject: " + mime.BEncoding.Encode("UTF-8", title) + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n" + body
	if _, e = w.Write([]byte(msg)); e != nil || w.Close() != nil {
		return rejected
	}
	c.Quit()
	return nil
}
