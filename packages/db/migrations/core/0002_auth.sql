-- Sign-in: hashed one-time links, hashed session ids, consents, linked Google accounts.
-- Raw tokens never reach the database; only SHA-256 hashes are stored.
CREATE TABLE verifications (
  token_hash     TEXT PRIMARY KEY,
  email_hash     TEXT NOT NULL,
  email_enc      TEXT NOT NULL,
  browser_hash   TEXT NOT NULL,               -- hash of the requesting browser's link cookie
  terms_version  TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL,
  used_at        INTEGER
);
CREATE INDEX verifications_email_idx ON verifications (email_hash, created_at);

CREATE TABLE sessions (
  id_hash       TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE consents (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('terms', 'health_data', 'ai_processing', 'marketing')),
  version     TEXT NOT NULL,
  granted_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  source      TEXT NOT NULL CHECK (source IN ('signup', 'settings')),
  PRIMARY KEY (user_id, purpose, granted_at)
);

CREATE TABLE oauth_accounts (
  provider          TEXT NOT NULL CHECK (provider IN ('google')),
  provider_user_id  TEXT NOT NULL,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at        INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);
