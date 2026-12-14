# 0032 More dishes

Goal: the owner asked for a much larger dish library, kept accurate.

- 114 new dishes in `packages/library/src/more.ts` (153 → 267): noodle soups, porridges, rice plates, xôi, bánh, mains, canh, greens, starches, snacks.
- Every ingredient line uses one of the 101 USDA SR Legacy entries already in `ingredients.ts`. No new ingredient, so no new unverified number. Dishes that need an ingredient we have not matched to USDA (chả lụa, bò viên, mắm tôm, nem chua…) are left out on purpose.
- kcal and macros are computed by `@hara/core` from those grams, as for the first 153. Grams per serving and steps are AI-drafted and `reviewed: false`, same as before.
- Copy that said "153 món" now reads the count from the library.
- Effect: the weekly planner draws from a larger pool, so the current week reshuffles once after deploy.
- Risk: low. Library data only; no schema, storage, auth, payments or AI cost change.
