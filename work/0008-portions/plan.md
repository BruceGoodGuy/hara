# 0008 — Portion fitting

Risk: low (pure functions, no I/O, no personal data).

## Scope
- `packages/core/src/portions.ts`: `fitPortions(dishes, target)` picks a portion factor per
  dish (0.5x to 2x in 0.25 steps) so the day's totals land within ±5% of the calorie target
  with protein at 95% of target or more; `scaleIngredients()` rounds to 5 g (1 g under 20 g).
- Greedy local search with single and paired moves; deterministic, so the browser and the
  API get the same answer. `withinTarget: false` tells the caller to swap a dish instead.
- Tests: `packages/core/test/portions.test.ts`.

## Not in this change
- Choosing which dishes go into a day (the menu solver). That needs the recipe library.
