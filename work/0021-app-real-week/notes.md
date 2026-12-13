# Notes
- 2026-12-13: smoke run in happy-dom of the built /app page: Week, day switch, recipe, servings stepper,
  shopping list (57 ingredients for a 2,080 kcal / 128 g week), tick, rebuild. All rendered.
- Shopping list grams for rice and noodles are cooked weights, as in the library; the screen says so.
- 2026-12-13: follow-up branch feat/0022-app-today-real: Today shows the real date and today's meals from the
  same week (one shared seed), each opening the real recipe; recipe back button returns to Today or Week.
- 2026-12-13: feat/0023-dish-steps: AI-drafted Vietnamese steps for all 153 dishes (packages/library/src/steps.ts,
  "@N" = N-minute timer), shown on the recipe and in a new cooking mode (#rcook), labelled AI and unreviewed.
  The D1 seed now writes them to recipes.steps_json instead of '[]'.
- 2026-12-13: feat/0024-today-tracking: Today's eaten kcal and macros come from planned meals the user ticks as
  eaten plus quick logs, held in page memory only (nothing saved, nothing sent). The sample lunch card and sample
  meal rows are hidden while a real week exists.
