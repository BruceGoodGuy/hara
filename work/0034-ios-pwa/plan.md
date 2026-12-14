# 0034 iOS PWA fixes

Risk: low (UI only; meal-log storage unchanged).

- Logo opened Safari's overlay: it linked to `/`, outside the PWA scope. It now goes to `#today`, and a web manifest sets `scope: "/"` so other site links stay in the app.
- Swipe-back: screen changes used `replaceState`, so there was no history. Screens now push a history entry, and each open sheet pushes one; back closes the sheet.
- Keyboard covering sheets: a `visualViewport` listener sets `--kb` and `--vvh`; phone sheets sit above the keyboard and fit the visible height.
- Dish picker: sticky search with kind chips, meal-suited dishes first, a clear selected state, picking a dish replaces the untouched plan prefill, and the save button shows the dish count and kcal.
- Meal cards: rounded with inner padding so thumbnails no longer touch the border.

No new dependency. No new data stored.
