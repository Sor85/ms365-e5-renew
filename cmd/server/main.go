package main

import (
	"context"
	"errors"
	"gopkg.in/yaml.v3"
	"log"
	"net/http"
	"os"
	"os/signal"
	"renew.local/server/internal/api"
	"renew.local/server/internal/graph"
	"renew.local/server/internal/scheduler"
	"renew.local/server/internal/security"
	"renew.local/server/internal/storage"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	cfg := struct {
		Listen string `yaml:"listen"`
		Data   string `yaml:"data_dir"`
		Secure bool   `yaml:"secure_cookie"`
	}{":1069", "data", false}
	f, e := os.Open("config.yaml")
	if e == nil {
		defer f.Close()
		dec := yaml.NewDecoder(f)
		dec.KnownFields(true)
		if e = dec.Decode(&cfg); e != nil {
			return e
		}
	} else if !errors.Is(e, os.ErrNotExist) {
		return e
	}
	if v := os.Getenv("DATA_DIR"); v != "" {
		cfg.Data = v
	}
	if v := os.Getenv("LISTEN_ADDR"); v != "" {
		cfg.Listen = v
	}
	if e = os.MkdirAll(cfg.Data, 0700); e != nil {
		return e
	}
	vault, e := security.Vault(cfg.Data)
	if e != nil {
		return e
	}
	db, e := storage.Open(cfg.Data)
	if e != nil {
		return e
	}
	defer db.Close()
	if err := security.SetAdmin(db, os.Getenv("ADMIN_PASSWORD")); err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	sender := api.ConfiguredSender()
	engine := scheduler.Engine{DB: db, Vault: vault, Run: graph.New(sender.Preview).Run, Sender: sender}
	stopped := make(chan struct{})
	go func() { defer close(stopped); engine.Serve(ctx) }()
	defer func() { stop(); <-stopped }()
	srv := &http.Server{Addr: cfg.Listen, Handler: api.WithContext(ctx, db, vault, cfg.Secure), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 75 * time.Second, IdleTimeout: time.Minute}
	done := make(chan error, 1)
	go func() { done <- srv.ListenAndServe() }()
	select {
	case e := <-done:
		return e
	case <-ctx.Done():
		timeout, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(timeout)
	}
}
