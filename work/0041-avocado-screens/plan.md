# 0041 Avocado screens (part 2 of the avocado redesign)

Risk: low (UI only; no data, auth, payments or AI cost).

## Why
User asked to move to avocado green and take the layout of the reference design. PR 48 did the
theme, Today macro row, stacked meal blocks and tab bar. This part takes the remaining screens.

## What
- Dish detail (`S.recipe`, `S.rrec`): plate cut off by the left edge, big kcal on the right,
  short bars for protein, carbs and fat (fat only where the library has it). Bar length is the
  share of the dish's energy, from the numbers the app already has (computed by `packages/core`).
  The three-column facts row is replaced by one "N phút nấu" line, since kcal and protein are now in the hero.
- Portion edit in "Chỉnh nguyên liệu, số": a horizontal ruler of servings (0,5 to 10, plus the
  current value) with the selected number large in the middle. Each stop is a 64 px button,
  `aria-pressed`, and scrolls to the centre on change (instant when reduced motion is on).
- "Ăn món khác" picker: dish kinds move from a horizontal chip row to a green left rail with a
  white pill for the selected kind, like the tab bar.
- Weight screen and onboarding already match (big number with weekly change; green start
  screen with the plate), so no change beyond the "green line" copy fix in English.

## Checks
typecheck, all tests, web build, smoke run6/7/8, screenshots light and dark.
