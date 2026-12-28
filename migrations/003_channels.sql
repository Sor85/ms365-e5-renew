-- +goose Up
CREATE TABLE channels (
 id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, config BLOB NOT NULL, last_sent TEXT, last_error TEXT
);
CREATE INDEX channel_owner ON channels(owner);
-- +goose StatementBegin
CREATE TRIGGER clear_blocked_channels AFTER UPDATE OF status ON users WHEN NEW.status=-1 BEGIN
 DELETE FROM channels WHERE owner=NEW.id;
END;
-- +goose StatementEnd
CREATE TABLE delivery_limits(owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, action TEXT NOT NULL, until_time INTEGER NOT NULL, PRIMARY KEY(owner,action));
