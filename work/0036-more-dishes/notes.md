# Notes — 0036

- 2026-12-14: Drafted 161 dishes, 31 new ingredients (all unverified). Tests pass (library 10). Waiting for owner's USDA run.

## 2026-12-14: USDA check done
- Ran `import:usda` against the SR Legacy CSV (2018-04) the owner supplied. All 31 new ingredients matched their exact SR Legacy description.
- Three values corrected to the CSV: instant_noodle fiber 2.3 → 2.9 (macros rounded to CSV); cola 37 → 42 kcal (fat 0.25, carbs 10.36, sodium 3); chicken_wing sodium 73 → 84.
- UNVERIFIED is empty; test expects 132 verified ingredients. 314 dishes total.
- Deploy: `pnpm deploy:web && pnpm deploy:api`. No migration or seed.
