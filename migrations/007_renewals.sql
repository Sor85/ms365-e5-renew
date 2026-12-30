-- +goose Up
-- renewed 是检测到续订的时间，since 是此前最近一次成功查询的时间，续订发生在两者之间。
-- previous 是续订前的到期时间，为空表示续订时订阅已不是正常状态。
CREATE TABLE renewals (
 account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 renewed INTEGER NOT NULL, since INTEGER NOT NULL, previous INTEGER, expires INTEGER NOT NULL,
 PRIMARY KEY(account,renewed)
);
-- +goose StatementBegin
CREATE TRIGGER clear_renewals AFTER UPDATE OF username ON accounts WHEN NEW.username<>OLD.username BEGIN
 DELETE FROM renewals WHERE account=NEW.id;
END;
-- +goose StatementEnd
