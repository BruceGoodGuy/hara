-- 0003: fields the shared dish library needs.
-- Ingredients: sodium for the high-sodium flag, tags (free sugar, purine), and whether the
-- values were checked against their source. Recipes: kind, meals, cook time, flags, review.
ALTER TABLE ingredients ADD COLUMN sodium_mg_100g REAL NOT NULL DEFAULT 0 CHECK (sodium_mg_100g >= 0);
ALTER TABLE ingredients ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json));
ALTER TABLE ingredients ADD COLUMN verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1));
ALTER TABLE recipes ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(meta_json));
