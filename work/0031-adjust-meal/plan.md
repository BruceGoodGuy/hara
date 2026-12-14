# 0031 Adjust a logged dish instead of being locked to the recipe

Risk: medium (UI only; meal log shape unchanged). People eat more or less noodles, skip the meat, add fatty broth.

- "Adjust or swap" on each meal opens the sheet with the planned dishes already in it.
- Each library dish in the sheet has "Adjust ingredients, numbers": servings in half steps, each ingredient None / Less / Usual / More, extras (fatty broth 10 g, egg 50 g) by count, and a direct edit of kcal and macros. The total updates as they tap.
- Numbers are recomputed with `recipeNutrition` from the ingredient table; the item name notes what changed ("Phở bò tái (nhiều bún/bánh phở, thêm nước béo)") so the log reads right later.
- Stored as the existing `items[]` fields only (extra in-memory fields are dropped before sending); no API or schema change.
