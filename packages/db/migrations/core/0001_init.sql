-- hara-core: application data. No health data here (see migrations/health).
-- Auth tables (sessions, accounts, verifications, consents) come with the auth change (work/0006-auth).
-- D1 enforces foreign keys by default.

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  email_hash  TEXT NOT NULL UNIQUE,            -- HMAC of the normalised email, for lookup
  email_enc   TEXT NOT NULL,                   -- encrypted email (packages/crypto)
  created_at  INTEGER NOT NULL,                -- unix ms
  locale      TEXT NOT NULL DEFAULT 'vi' CHECK (locale IN ('vi', 'en')),
  tz          TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleting')),
  deleted_at  INTEGER
);

-- Non-health profile. Body weight lives in hara-health (weigh_ins).
CREATE TABLE profiles (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sex            TEXT CHECK (sex IN ('male', 'female')),
  birth_year     INTEGER CHECK (birth_year BETWEEN 1900 AND 2100),
  height_cm      REAL CHECK (height_cm BETWEEN 100 AND 250),
  activity       TEXT CHECK (activity IN ('sedentary', 'sedentary_training', 'active', 'very_active')),
  goal           TEXT CHECK (goal IN ('lose', 'cut_preserve', 'maintain', 'muscle', 'gain')),
  cooking_level  TEXT CHECK (cooking_level IN ('beginner', 'home', 'confident')),
  budget_vnd     INTEGER CHECK (budget_vnd >= 0),
  taste_json     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(taste_json)),
  updated_at     INTEGER NOT NULL
);

CREATE TABLE ingredients (
  id               TEXT PRIMARY KEY,
  name_vi          TEXT NOT NULL,
  name_en          TEXT NOT NULL,
  kcal_100g        REAL NOT NULL CHECK (kcal_100g >= 0),
  protein_100g     REAL NOT NULL CHECK (protein_100g >= 0),
  carbs_100g       REAL NOT NULL CHECK (carbs_100g >= 0),
  fat_100g         REAL NOT NULL CHECK (fat_100g >= 0),
  fiber_100g       REAL NOT NULL DEFAULT 0 CHECK (fiber_100g >= 0),
  unit_rules_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(unit_rules_json)),
  source_ref       TEXT NOT NULL                -- where the nutrition values come from
);

CREATE TABLE recipes (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  source            TEXT NOT NULL CHECK (source IN ('ai', 'editor')),
  owner_id          TEXT REFERENCES users(id) ON DELETE CASCADE,  -- NULL = shared library
  lang              TEXT NOT NULL DEFAULT 'vi' CHECK (lang IN ('vi', 'en')),
  title             TEXT NOT NULL,
  servings          INTEGER NOT NULL DEFAULT 1 CHECK (servings > 0),
  steps_json        TEXT NOT NULL CHECK (json_valid(steps_json)),
  ingredients_json  TEXT NOT NULL CHECK (json_valid(ingredients_json)),
  macros_json       TEXT NOT NULL CHECK (json_valid(macros_json)),  -- per serving
  version           INTEGER NOT NULL DEFAULT 1,
  public            INTEGER NOT NULL DEFAULT 0 CHECK (public IN (0, 1)),
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  CHECK (public = 0 OR (status = 'published' AND owner_id IS NULL))
);
CREATE INDEX recipes_public_idx ON recipes (public, status);
CREATE INDEX recipes_owner_idx ON recipes (owner_id);

CREATE TABLE plans (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start     TEXT NOT NULL,                 -- ISO date, Monday, user's time zone
  targets_json   TEXT NOT NULL CHECK (json_valid(targets_json)),
  created_by     TEXT NOT NULL CHECK (created_by IN ('code', 'ai')),
  rebuilds_used  INTEGER NOT NULL DEFAULT 0 CHECK (rebuilds_used >= 0),
  created_at     INTEGER NOT NULL,
  UNIQUE (user_id, week_start)
);

CREATE TABLE menu_items (
  plan_id         TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  day             INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6),
  meal            TEXT NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id       TEXT NOT NULL REFERENCES recipes(id),
  portion_factor  REAL NOT NULL DEFAULT 1 CHECK (portion_factor > 0 AND portion_factor <= 3),
  PRIMARY KEY (plan_id, day, meal)
);

CREATE TABLE logs (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ts          INTEGER NOT NULL,
  recipe_id   TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  quick_json  TEXT CHECK (quick_json IS NULL OR json_valid(quick_json)),
  kcal        REAL NOT NULL CHECK (kcal >= 0),
  protein_g   REAL NOT NULL CHECK (protein_g >= 0),
  carbs_g     REAL NOT NULL CHECK (carbs_g >= 0),
  fat_g       REAL NOT NULL CHECK (fat_g >= 0)
);
CREATE INDEX logs_user_ts_idx ON logs (user_id, ts);

CREATE TABLE prices (
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ingredient_id  TEXT NOT NULL REFERENCES ingredients(id),
  vnd_per_unit   INTEGER NOT NULL CHECK (vnd_per_unit >= 0),
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (user_id, ingredient_id)
);

-- v1 has no auto-renewal: a trial or a one-off paid period, nothing charged later.
CREATE TABLE subscriptions (
  user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider            TEXT CHECK (provider IN ('payos', 'momo')),
  status              TEXT NOT NULL CHECK (status IN ('trial', 'active', 'expired')),
  trial_end           INTEGER,
  current_period_end  INTEGER,
  external_ref        TEXT,
  updated_at          INTEGER NOT NULL
);
