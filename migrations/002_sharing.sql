-- +goose Up
CREATE TABLE settings (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 allow_register INTEGER NOT NULL DEFAULT 0,
 notice TEXT NOT NULL DEFAULT '',
 default_quota INTEGER NOT NULL DEFAULT 1 CHECK(default_quota BETWEEN 1 AND 999),
 resume_days INTEGER NOT NULL DEFAULT 30 CHECK(resume_days BETWEEN 30 AND 999)
);
INSERT INTO settings(singleton) VALUES (1);
-- +goose StatementBegin
CREATE TRIGGER revoke_blocked AFTER UPDATE OF status ON users WHEN NEW.status=-1 BEGIN
 DELETE FROM sessions WHERE user_id=NEW.id;
 DELETE FROM accounts WHERE owner=NEW.id;
END;
-- +goose StatementEnd
