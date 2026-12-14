# 0046 Four layout fixes and app feel on phones

User picked all four review proposals, and asked that the installed app feel native (no zoom, no text selection on long press).

1. Today: drop the protein/carbs/fibre tray that repeated the top number row. The Left/Eaten switch moves above that row, and each number gets a thin bar for progress toward its target. In first-use mode the macro numbers open their explainer, as the tray did.
2. Shopping list: grouped by shelf (vegetables and fruit; meat, fish, eggs, tofu; rice, noodles, bread, tubers; seasoning; dairy, beans, nuts, drinks). The shelf comes from each ingredient's USDA description (`shopGroup`), with a unit test for the tricky prefixes.
3. Dish page: servings use the same ruler as the dish editor (0.5 to 10).
4. Selected chips everywhere use the white pill with a soft shadow.
5. App page only: viewport blocks zoom, `touch-action: manipulation`, iOS gesture events prevented, no text selection or long-press menu outside fields, no overscroll bounce, number field font 16px so iOS does not zoom on focus. Marketing pages keep zoom.

No new dependency.
