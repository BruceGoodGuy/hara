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
- 2026-12-13: Second run: beef_ground, rice_brown_cooked, sweet_potato, egg_noodle matched (egg noodle sodium
  5 -> 165, salted variant). 95 verified. 6 still provisional (beef_lean, beef_brisket, chicken_breast,
  sticky_rice_cooked, rice_noodle, water_spinach); descriptions corrected to likely SR names. Owner: MVP for
  friends' testing, no need for more runs now.
- 2026-12-13: Owner does not accept provisional values. Brisket set to the flat-half lean-only entry the owner's
  run listed. import-usda now prints every SR entry matching keywords for the 6 unconfirmed ingredients, with
  values, so one more run settles them. Any ingredient USDA truly lacks gets dropped or its dishes changed.
- 2026-12-13: Third run: beef_lean (top round steak lean 0" all grades), beef_brisket (flat half lean 0" all grades),
  chicken_breast (no added solution), sticky rice, rice noodles set to exact SR values. 100/101 verified. Water spinach:
  'swamp cabbage' search found nothing; used by 4 dishes; owner to choose broader search, substitute or drop.
- 2026-12-13: Wider search found water spinach as "Water convolvulus,raw". All 101 ingredients verified.
