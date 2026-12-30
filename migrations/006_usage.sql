-- +goose Up
ALTER TABLE subscriptions ADD COLUMN assigned INTEGER;
ALTER TABLE subscriptions ADD COLUMN license_error TEXT;
ALTER TABLE subscriptions ADD COLUMN storage_total INTEGER;
ALTER TABLE subscriptions ADD COLUMN storage_remaining INTEGER;
ALTER TABLE subscriptions ADD COLUMN storage_error TEXT;
