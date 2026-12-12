-- Proviso D1 schema. Every user-owned row carries user_id; every query filters by it.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credentials (
  id TEXT PRIMARY KEY,              -- base64url credential id
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,          -- base64url COSE key
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credentials_user ON credentials(user_id);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  user_id TEXT,
  display_name TEXT,
  kind TEXT NOT NULL,                -- 'register' | 'login'
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS systems (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  system_id TEXT,
  ts TEXT NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  hash TEXT NOT NULL,
  prev_hash TEXT,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_audit_user_ts ON audit_events(user_id, ts);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, day)
);

-- Regulatory knowledge base (chunks of the AI Act), with full-text index.
CREATE TABLE IF NOT EXISTS provisions (
  chunk_id TEXT PRIMARY KEY,         -- e.g. art_6#3 or anx_III#4
  provision_id TEXT NOT NULL,        -- e.g. art_6, anx_III, rct_47
  kind TEXT NOT NULL,                -- article | annex | recital
  number TEXT NOT NULL,
  title TEXT NOT NULL,
  paragraph TEXT,
  text TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  version TEXT NOT NULL,
  binding TEXT NOT NULL,             -- operative | recital
  amended INTEGER NOT NULL DEFAULT 0,
  ord INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provisions_pid ON provisions(provision_id);

CREATE VIRTUAL TABLE IF NOT EXISTS provisions_fts USING fts5(
  chunk_id UNINDEXED, title, text, tokenize = 'porter'
);

CREATE TABLE IF NOT EXISTS kb_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reg_monitor (
  id TEXT PRIMARY KEY,
  checked_at TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT NOT NULL
);
