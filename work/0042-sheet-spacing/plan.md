# 0042 Meal sheet spacing and ingredient levels

Risk: low (UI only).

## Why
User screenshots: in "Sáng: bạn đã ăn gì?" picked dishes touched each other, text wrapped under
"Đã chọn", the search box was green on the white sheet, and the Không/Ít/Vừa/Nhiều control looked heavy.

## What
- Inputs on sheets (`.qs`, `.kbig`, `.mtile`) use `--sunk` instead of `--bg`, which turned green in 0040.
- Picked dish rows: 6 px gap, inner padding, and a round check instead of the "Đã chọn" text
  (kept for screen readers), so the kcal line no longer wraps.
- More room in tray rows and in the kind rail; the active pill no longer touches the rail edge.
- Ingredient levels: name and grams on one line, a slim 4-stop track under it (same 4 levels,
  same `swedl` action), 48 px tall stops with `aria-pressed`.

## Checks
typecheck, tests, web build, smoke 6/7/8, 390 px screenshots light and dark.
