# 0030 AI estimate for a dish that isn't in the library

Risk: **high** (new AI call path, counts against AI cost caps). Needs owner approval before merge.

## What
- `POST /v1/ai/estimate {text}`: the person types the dish they ate ("1 tô bún bò Huế"). The model only picks ingredient ids and grams from the library's ingredient table; kcal, protein, carbs and fiber are computed by `packages/core` (`recipeNutrition`), same as AI dishes. No number from the model is shown.
- Same gates as `/v1/ai/dishes`: session, `ai_processing` consent, API key, plan, then a reservation in the user and app ledgers (kind `other`, 800 VND reserved, settled with real tokens). `AI_BUDGET_VND` still caps the app.
- Nothing is stored server side. The person sees the numbers in the manual form, labeled AI with the ingredient breakdown, can edit them, then saves to their own encrypted meal log (PR 35).
- Data sent to Anthropic: only the dish text, under the existing AI consent. No new processor, no new secret, no new dependency.

## Checks
- API tests: consent gate, only the text reaches the model, numbers match core, ledgers settle; 422 on empty or link text, 502 on non-food or unknown ingredients; 429 when the app budget is zero.
- Web: request test, jsdom smoke of the button (empty name error, busy state, fields filled, AI note, save).
