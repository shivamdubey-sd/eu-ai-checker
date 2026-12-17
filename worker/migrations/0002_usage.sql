-- Visitor allowances (rolling 24 hours). Keys are hashed IPs, signed visitor ids or ticket ids;
-- no raw IP addresses or user text are stored. Rows older than 2 days are purged by the cron.
CREATE TABLE IF NOT EXISTS usage_events (
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_events_key_kind_ts ON usage_events(key, kind, ts);
