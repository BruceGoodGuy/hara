# 0015 — Dish library

Risk: medium (adds health-related flags; no user health data touched). Needs Gate A.

## Data sources and licences
- **USDA FoodData Central, SR Legacy** — public domain, CC0 1.0; FDC asks to be named as the
  source ("U.S. Department of Agriculture, Agricultural Research Service. FoodData Central").
  Each ingredient row stores the exact SR Legacy description in `source_ref`.
- **Bảng thành phần thực phẩm Việt Nam (Viện Dinh dưỡng, 2007)** — not used yet. No open licence
  found; needs the owner to ask Viện Dinh dưỡng for permission before we copy its values.

## Design
- `packages/core/src/recipes.ts`: `recipeNutrition(lines, servings, lookup)` returns per-serving
  kcal, protein, carbs, fat, fiber, sodium and flags. Pure, tested.
- Flags (facts about the dish, with sources):
  - `high_sodium`: sodium per serving above 1/3 of 2,000 mg (WHO 2012 sodium guideline).
  - `high_free_sugar`: free sugar above 10% of the dish's energy (WHO 2015 sugars guideline).
  - `high_purine`: contains organ meat, shellfish or sardines (ACR 2012 gout guideline,
    Khanna et al., Arthritis Care Res 2012;64(10):1431-46).
- `CONDITION_FLAGS` proposes hypertension → sodium, diabetes → free sugar, gout → purine.
  **Owner decision** before any warning is shown to users.
- `packages/library`: `ingredients.ts` (101 ingredients), `dishes.ts` (153 dishes, compact rows),
  `index.ts` (parsed dishes with computed nutrition), `seed.ts` (`librarySeedSql`, idempotent
  `INSERT OR REPLACE`, everything `draft`, not public).
- Migration `core/0003_library.sql` (additive): ingredient sodium, tags, verified; recipe `meta_json`.
- `scripts/import-usda.ts`: compares our values with the official SR Legacy CSV.

## Known limits
- Ingredient values were entered by AI from SR Legacy and are **provisional** (`verified: false`):
  this build environment could not download the official files. Run the import script on the
  official CSV, fix differences, then set `verified`.
- Broths made from bones are not counted; phở/bún bowls read slightly low.
- Recipe steps are empty for now; dish images and steps come later.

## Tests
- Core: sums, servings, each flag at its threshold, input errors.
- Library: ≥150 dishes, every meal and kind covered, plausible numbers, all drafts, seed loads into
  the real migrations and is idempotent.

No new dependencies.
