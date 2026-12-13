# 0020 — Weekly menu

- A person enters daily calories and protein (or comes from the calculator) and gets 7 days of meals.
- Each day lands within 5% of the calorie target with at least 95% of the protein target, using
  library dishes scaled in portions of 0.5x to 2x (steps of 0.25).
- "Cook once for two meals" (product plan): dinner is cooked with extra servings for next day's lunch,
  each meal keeps its own portion.
- Optional filters for high blood pressure, diabetes and gout use the owner-approved
  `CONDITION_FLAGS` (WHO sodium and sugars guidelines, ACR 2012 gout guideline).
- Conditions never leave the device: no request, no storage.
- AI-authored content is labelled "AI" on the page.
