-- +goose Up
CREATE TABLE subscriptions (
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 sku TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', created TEXT, expires INTEGER,
 licenses INTEGER NOT NULL DEFAULT 0, checked INTEGER, error TEXT, next INTEGER NOT NULL DEFAULT 0,
 reminded INTEGER NOT NULL DEFAULT 0
);
DROP TRIGGER schedule_edit;
CREATE TABLE new_alerts(account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL DEFAULT '',body TEXT NOT NULL DEFAULT '',attempt INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL,PRIMARY KEY(account,channel,kind));
INSERT INTO new_alerts(account,channel,kind,attempt,due) SELECT account,channel,'pause',attempt,due FROM alerts;
DROP TABLE alerts;
ALTER TABLE new_alerts RENAME TO alerts;
CREATE INDEX alert_due ON alerts(due);
-- +goose StatementBegin
CREATE TRIGGER schedule_edit AFTER UPDATE OF username,client,delegated ON accounts BEGIN
 UPDATE jobs SET generation=generation+1,due=unixepoch()+300,pause=NULL,failures=0,last_run=NULL,logs='[]' WHERE account=NEW.id;
 DELETE FROM alerts WHERE account=NEW.id AND (kind='pause' OR NEW.username<>OLD.username);
 DELETE FROM subscriptions WHERE account=NEW.id AND NEW.username<>OLD.username;
 UPDATE subscriptions SET next=0 WHERE account=NEW.id;
END;
-- +goose StatementEnd
