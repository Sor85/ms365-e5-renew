-- +goose Up
ALTER TABLE settings ADD COLUMN last_resume INTEGER;
ALTER TABLE settings ADD COLUMN installed INTEGER NOT NULL DEFAULT 0;
UPDATE settings SET installed=unixepoch();
CREATE TABLE jobs (
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 generation INTEGER NOT NULL DEFAULT 1, due INTEGER, pause TEXT, failures INTEGER NOT NULL DEFAULT 0,
 last_run INTEGER, logs TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX due_jobs ON jobs(due) WHERE due IS NOT NULL;
-- Existing records were created before outbound execution was available.
INSERT INTO jobs(account,pause) SELECT id,'升级后需重新确认配置和授权' FROM accounts;
-- +goose StatementBegin
CREATE TRIGGER schedule_insert AFTER INSERT ON accounts BEGIN
 INSERT INTO jobs(account,due) VALUES(NEW.id,unixepoch()+300);
END;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE TRIGGER schedule_edit AFTER UPDATE OF username,client,delegated ON accounts BEGIN
 UPDATE jobs SET generation=generation+1,due=unixepoch()+300,pause=NULL,failures=0,last_run=NULL,logs='[]' WHERE account=NEW.id;
 DELETE FROM alerts WHERE account=NEW.id;
END;
-- +goose StatementEnd
CREATE TABLE counters(day TEXT NOT NULL,account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,delegated INTEGER NOT NULL,api TEXT NOT NULL,requests INTEGER NOT NULL,fail INTEGER NOT NULL,seconds REAL NOT NULL,PRIMARY KEY(day,account,delegated,api));
CREATE TABLE alerts(account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,attempt INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL,PRIMARY KEY(account,channel));
CREATE INDEX alert_due ON alerts(due);
CREATE TABLE runtime(day TEXT PRIMARY KEY,sync REAL NOT NULL,elapsed REAL NOT NULL);
