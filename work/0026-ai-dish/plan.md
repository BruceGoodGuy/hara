# 0026 AI dish suggestions

## Goal
A signed-in user can ask for "a dish like this one". AI writes a new dish from the
ingredient library; the app computes every number (kcal, macros, fiber) in `packages/core`.

## How
- `POST /v1/ai/dishes` (apps/api/src/routes/ai.ts): needs the `ai_processing` consent,
  the `ANTHROPIC_API_KEY` secret and the quota ledger. Reserves an estimate in the user
  ledger and the app ledger, settles the real token cost, releases on failure.
- The model gets the ingredient catalog (ids and names) and the meal with kcal and protein
  targets. No name, email, weight or health data is sent.
- The draft is checked: only known, not-avoided ingredient ids, 1–1000 g, 1–12 steps,
  no links or markup. Saved as a private `draft` recipe with `source = 'ai'`.
- The app labels it "Món do AI viết riêng cho bạn, chưa được duyệt".
- New consent card for AI on /app/du-lieu; consent dialog on the recipe screen.

## New dependency
`@anthropic-ai/sdk` 1.17.0, pinned exact. Official Anthropic client; gives typed structured
output (`messages.parse` with a zod schema) so the draft shape is validated before use.
Published 2026-12-03, more than 7 days ago; its transitive packages are older still.

## Owner settings before it runs (hard stop: new secret, new data processor)
- `wrangler secret put ANTHROPIC_API_KEY --env production` (owner runs it).
- `AI_BUDGET_VND` in wrangler.jsonc is "0", so AI stays paused until raised.
- Optional `AI_GATEWAY_URL` to route through Cloudflare AI Gateway.
- Consent text names Anthropic (USA); it was drafted by AI and has no lawyer review.

## Risk
High: new data processor, consent text, AI cost caps.
