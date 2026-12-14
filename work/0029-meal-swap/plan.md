# 0029 Log what was actually eaten

Risk: **high** (changes the shape of health data stored in HEALTH_DB meal days). Needs owner approval before merge.

## Why
People don't always eat the planned dish (beef stew suggested for breakfast is not cooked at 6am). Today a meal can only be marked "eaten". When they eat something else, Hara should become a normal intake log for that meal.

## What
- Each meal on Today gets "Ate something else" next to "Eaten". A sheet lets them search the 153-dish library, step portions in half servings, or type in a dish that isn't listed (name, kcal, protein, carbs, fiber).
- A swapped meal shows what was eaten plus a short "The plan was ..." line. "Back to the planned dish" undoes it. The quick add button logs a snack the same way.
- Day totals use what was eaten for swapped meals and the plan for the rest.
- `PUT /v1/me/meals/:day` accepts optional `items[]` per meal (id?, name, portion, kcal, protein, carbs, fiber), bounded and strict. It stays inside the encrypted per-user blob: no migration, nothing in KV, nothing logged.
- Library dish numbers come from `packages/core` via the library; typed-in entries are the user's own numbers for their own log.

## Not in this PR
- AI estimate for a dish that isn't in the library (new AI cost path, separate high-risk PR).

## Checks
- API test: round trip of items, blob doesn't contain the typed name, 422 on bad items.
- Web tests: search, portions, swap totals, save and restore.
- jsdom smoke: open sheet, add library dish, step portion, typed entry with validation, save, PUT body has items.
