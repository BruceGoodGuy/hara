# Plan — 0036 More dishes

Risk: low (recipe data only; no health data, no schema change, no new dependency).

- Add 161 dishes to `packages/library/src/dishes.ts` and their steps to `steps.ts` (153 → 314).
- Add 31 ingredients to `ingredients.ts` (101 → 132), marked unverified until the owner runs
  `pnpm --filter @hara/library import:usda <SR Legacy CSV folder>`; then set the official values
  and mark them verified. The script now prints values for keyword searches and candidates, so
  one run settles them.
- Portions follow common Vietnamese servings (e.g. a noodle bowl ~250 g cooked noodles; a hot-pot
  dish is one person's share).
- Deploy: library data is bundled into the web and API builds; no migration or seed needed.

Dishes that use a stand-in ingredient (flagged for review):
- bánh canh, cao lầu, bánh đa cua: cooked rice noodles stand in for their own noodles.
- bánh ướt, bánh bèo, bánh giò, bột chiên, bánh khọt: rice flour counted by dry weight.
- bánh bao, bánh tiêu, bánh quẩy, hoành thánh: wheat flour counted by dry weight.
- chả lụa, bò viên, chả cá, nem nướng: made from lean meat or fish plus tapioca, not a factory product.
- bò nướng lá lốt: the leaf is not counted. Rau răm and similar herbs in small amounts are not counted.
- Beer and other alcohol are left out: alcohol energy does not fit the macro check yet.
