# 0025 Meal history

Risk: high (health data, consent text).

- Save the meals marked eaten on Today, per day, in hara-health (`meal_days`, migration health/0002),
  one AES-256-GCM field per day via packages/crypto, behind the `health_data` consent (same as weigh-ins).
- API: `PUT /v1/me/meals/:day` (empty list deletes the day), `GET /v1/me/meals?from&to`, `DELETE /v1/me/meals`
  (no consent needed, like weigh-in delete). Every save and delete writes an audit event.
- Kcal and macros saved are the ones the screen shows, computed by packages/core via real-week.ts.
- Web: the eaten toggle asks for the health consent once, then saves; on reload today's meals that still
  match the menu show as eaten. The week's menu seed is kept in localStorage `hara-week` (a random number,
  not personal) so the menu no longer changes on every reload.
- Withdrawal on /app/du-lieu also deletes all saved meals before revoking consent.
- Consent text (AI draft, not reviewed by a lawyer) now names meals as well as weight.

Deploy: `pnpm db:migrate:remote`, then `pnpm deploy:api`, then `pnpm deploy:web`.
