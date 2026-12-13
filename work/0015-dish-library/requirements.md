# 0015 — Dish library: requirements

The weekly menu cannot be built until there is a shared library of dishes to pick from.

- About 150 familiar Vietnamese dishes, each stored as a recipe: grams of each ingredient per serving.
- Calories, protein, carbs and fat are computed in `packages/core` from ingredient values, never typed in.
- Each dish has a kind (one-bowl meal, main, soup, vegetable side, starch, snack), suitable meals and a cook time.
- Each dish carries nutrient flags with a cited source, so condition rules can use them later.
- Ingredient values come from a source whose licence allows commercial use, recorded per ingredient.
- Dishes drafted by AI stay drafts until the owner reviews them; nothing is public yet.
