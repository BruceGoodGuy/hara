# 0011 — AI quota ledgers

Goal: enforce the AI cost caps from docs/architecture.md §7 before any model call exists.

- `packages/core/src/quota.ts`: pure ledger (reserve → settle | release), Vietnam-time month
  and Monday week periods, abandoned reservations released after 15 minutes, idempotent ids.
- `apps/api/src/quota/ledger-do.ts`: `QuotaLedger` Durable Object (SQLite-backed, Free plan),
  one instance per user (`user:<id>`) plus `app:global` for the app-wide budget.
- `apps/api/src/quota/limits.ts`: trial 3,000 VND, paid 20,000 VND per month, 3 rebuilds per
  week, 20 new dishes per month; app budget from `AI_BUDGET_VND`, fail-closed at 0.

No new dependencies. Not wired to routes yet: the AI route PR calls reserve/settle.

Acceptance: tests cover cap, weekly and monthly reset in Vietnam time, release, stale
reservations, idempotent retry and double settle.
