# 0021 App: real week, recipes and shopping list

Owner go-ahead: "Làm tiếp đi" and "gộp hết đi" (2026-12-13). Risk: medium (UI only, no storage, no network).

## Goal
Replace the sample data in the /app Week tab with the real `@hara/core` planner over the 153-dish library,
open each planned dish as a real recipe (scaled ingredients, kcal and protein from core), and build the
week's shopping list from the menu.

## Tasks
1. `apps/web/src/app/real-week.ts`: `realWeek`, `headline`, `realRecipe`, `weekShopping`, `dishIngredientsEn`,
   `conditionsFromMed`. Pure functions over the library, no I/O.
2. `hara-app.js`: Week tab (`S.week`) renders the real week for `tg()` targets; new screens `#rrec` (recipe)
   and `#rshop` (shopping list); "Rebuild" draws a new seed; library plates drawn from ingredient names.
3. Tests in `apps/web/test/real-week.test.ts`.

## Health data
Conditions the user shared in the prototype (`st.med.c`: bp, dm, gout) filter the menu in memory only.
Nothing is saved (localStorage keys unchanged) and nothing is sent (no fetch).

## Not in scope
The library has no cooking steps yet, so step-by-step cooking stays on the sample dish. Today tab, trips and
prices still use sample data.
