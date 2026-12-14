# 0043 UX review fixes

Risk: low (CSS and one icon fallback).

- Horizontal scrollers (`.hscroll`): `scroll-padding-inline:20px` so snapping no longer pulls the first card flush to the screen edge; `align-items:flex-start` so cards with one-line titles line up with two-line ones; tighter caption line-height.
- `ingIc`: ingredients with no drawing (oil, sugar, rice, starch) showed an empty circle; they now show a small neutral three-dot mark in the meal colours.

Proposals left for the owner (change a flow or remove a feature): remove the Today macro tray that repeats the top macro row; group the weekly shopping list by kind; use the servings ruler on the recipe page too; one active style for chips.
