# 0040 More ingredients and dishes

Goal: the owner still finds the library small (380 dishes) and wants more, kept accurate.

- 69 new ingredients in `packages/library/src/ingredients.ts`, each keyed to one exact USDA SR Legacy description. Values were copied from the SR Legacy CSV (2018-04) by script, and `scripts/import-usda.ts` reports all 201 ingredients ok.
  Examples: bắp bò, nạm bò, sách bò, lòng/tim/cật heo, gan/mề gà, trứng vịt, bồ câu, hàu, sò điệp, vẹm, bạch tuộc, cá ngừ, cá chép, cá mú, củ sen, hạt sen, rau đay, rau bí, cải cúc, thì là, đậu đỏ, đậu trắng, hồng xiêm, mãng cầu, chanh dây, bưởi, tương ớt.
- Purine tags follow the approved 0015 rule (organ meat, shellfish, small oily fish): liver, kidney, heart, gizzard are `purine_avoid`; tripe, intestine, shellfish and anchovy are `purine_limit`; tongue and tail are muscle/skin and get no tag.
- 190 new dishes in `packages/library/src/more2.ts` (380 → 570), including variants people log separately: phở tái nạm / tái bắp / đặc biệt / nạm, bún bò giò / bắp / đặc biệt, cơm tấm sườn / sườn chả / sườn non / đặc biệt, plus cháo, lẩu, cơm phần, seafood, offal, canh, rau, chè, drinks and fruit.
- Not added, because no exact source is available: ingredients only in the Vietnamese food composition table (huyết, bì heo, chả lụa, bò viên, mắm tôm, mắm nêm, nem chua, lạp xưởng, bánh tráng). The table has no public copy to check against, so dishes that need them (cơm tấm bì, bún mắm, bún bò có chả cua/huyết) stay out. "Cháo lòng" is listed as "không huyết".
- Effect: the weekly planner draws from a larger pool. Risk: low; library data only, no schema, storage, auth, payments or AI cost change. No migration or seed.
