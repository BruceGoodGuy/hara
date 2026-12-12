-- hara-health: sensitive personal data. Every value column ends in _enc and holds
-- AES-256-GCM ciphertext from packages/crypto (per-user key). Separate database so it
-- has its own binding, backup and delete path. No foreign keys across databases.
CREATE TABLE user_keys (
  user_id      TEXT PRIMARY KEY,
  wrapped_dek  TEXT NOT NULL,                  -- "k1.<kekVersion>...." from packages/crypto
  kek_version  INTEGER NOT NULL CHECK (kek_version > 0),
  created_at   INTEGER NOT NULL
);

CREATE TABLE weigh_ins (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL,                    -- ISO date in the user's time zone
  value_enc  TEXT NOT NULL CHECK (value_enc LIKE 'f1.%'),
  UNIQUE (user_id, day)
);

CREATE TABLE conditions (
  user_id     TEXT PRIMARY KEY,
  tags_enc    TEXT NOT NULL CHECK (tags_enc LIKE 'f1.%'),
  updated_at  INTEGER NOT NULL
);

CREATE TABLE integration_tokens (
  user_id     TEXT NOT NULL,
  provider    TEXT NOT NULL CHECK (provider IN ('intervals_icu', 'garmin')),
  token_enc   TEXT NOT NULL CHECK (token_enc LIKE 'f1.%'),
  scopes      TEXT NOT NULL,
  expires_at  INTEGER,
  PRIMARY KEY (user_id, provider)
);
