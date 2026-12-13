-- Meals marked eaten, one row per user and day. The whole day (which meals, which dishes, the
-- kcal and macros computed by packages/core) is one AES-256-GCM field from packages/crypto.
CREATE TABLE meal_days (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  day         TEXT NOT NULL,                   -- ISO date in the user's time zone
  value_enc   TEXT NOT NULL CHECK (value_enc LIKE 'f1.%'),
  UNIQUE (user_id, day)
);
