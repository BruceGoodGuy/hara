# 0021 — /app uses the signed-in account

Risk: medium. Uses the existing `GET/PUT /v1/me/profile` (hara-core, reviewed in 0013). No API,
schema, auth, consent or CSP change. No health data is sent: weight and the medical answers stay
in the page's memory; saving weigh-ins waits for the owner's consent wording (legal text, hard stop).

Owner go-ahead: the 07:09Z messages quoted in requirements.md.

Files: `apps/web/src/app/{account.ts,bridge.ts,hara-app.js}`, `apps/web/src/pages/app/index.astro`,
`apps/web/src/i18n/{vi,en}.json`, `apps/web/test/{account,design}.test.ts`.

- `account.ts`: pure mapping prototype profile ⇄ API profile, targets via `computeTargets`, three calls.
- `bridge.ts`: sets `globalThis.haraHooks` before the screens load, then loads sign-in state and profile.
- `hara-app.js`: calls the hooks (targets, onboarding done, weigh-in) and exposes `haraApp`; still no fetch.

Tests: mapping round trip, activity order, targets equal core's, maintenance when weight loss is ruled
out, calls are same-origin and never send weight. jsdom run of the built page signed in and out.
No new dependencies.
