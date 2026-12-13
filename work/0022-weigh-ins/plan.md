# 0022 — Save weight after consent, real weight trend

Risk: **high** (health data, consent). Needs the owner's approval before merge (AGENTS.md §4).
Uses the existing APIs only: `PUT /v1/consents/health_data`, `GET/PUT/DELETE /v1/me/weigh-ins`
(encrypted with the per-user key, reviewed in 0013). No API, schema, auth or CSP change. No new dependency.

Legal text: the consent wording in `i18n` (`health.*`) is drafted by AI under Luật Bảo vệ dữ liệu cá
nhân 91/2025/QH15 and Nghị định 356/2025/NĐ-CP, shown on screen as an AI draft not reviewed by a lawyer.
The owner reviews it before real release (hard stop: legal text).

Files: `apps/web/src/app/{account.ts,bridge.ts,health-page.ts,hara-app.js}`, `apps/web/src/pages/app/{index,du-lieu}.astro`,
`apps/web/src/styles/app.css`, `apps/web/src/i18n/{vi,en}.json`, `apps/web/test/account.test.ts`.

- First weigh-in while signed in without consent opens a `<dialog>` with the consent text. "Save my weight"
  grants `health_data` and saves; "Don't save" keeps the weight in memory for this visit only, asked once per visit.
- Weigh-ins: one per local day, rounded to 0.1 kg. Last 90 days loaded for the chart (one value per day,
  last weight carried forward) and smoothed with `weightTrend` from `@hara/core`.
- `/app/du-lieu`: status, give consent, or withdraw: delete each saved weigh-in of the last 12 months, then revoke.
  If any delete fails, consent stays and an error shows.

Tests: rounding and day, consent read, series carry-forward, withdraw order (deletes before revoke), failed
delete keeps consent. jsdom run of the built page: no consent → dialog → consent PUT then weigh-in PUT; with
consent → saved directly; trend shows the saved weights.
