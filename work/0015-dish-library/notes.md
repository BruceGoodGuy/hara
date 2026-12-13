# 0015 — notes

- 2026-12-13: Built core nutrition + flags, library package (101 ingredients, 153 dishes), migration 0003,
  seed SQL and USDA check script. All tests, typecheck and build pass locally.
- The session's network blocked fdc.nal.usda.gov, so values are provisional (AI-entered from SR Legacy).
- Next: owner approves plan, reviews dishes; run `pnpm --filter @hara/library import:usda <csv folder>`
  on the official SR Legacy download; decide on the Viện Dinh dưỡng table and on CONDITION_FLAGS;
  wire the seed into `wrangler d1 execute` for local/preview only.
- 2026-12-13: Owner approved the condition links (hypertension → sodium, diabetes → free sugar, gout → purine).
  Still open: dish review, verifying ingredient values against USDA.
- 2026-12-13: Owner ran import:usda on SR Legacy CSV 2018-04. 91 of 101 matched: 86 within 2%, 5 replaced
  (pork_lean, pork_ground, chicken_thigh, tofu, tofu_fried). 10 not found under their description stay
  provisional (UNVERIFIED in ingredients.ts). Script now accepts a unique prefix match and lists candidates.
