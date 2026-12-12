# 0007 — D1 schema and migrations

Risk: **high** (defines where health data is stored). Owner approval needed before merge.

## Scope
- `packages/db/migrations/{core,health,audit}/0001_init.sql`: tables from architecture §5.2,
  minus the auth tables (sessions, accounts, verifications, consents), which belong to 0006-auth.
- `packages/db/src/index.ts`: `forUser(db, userId)` guard that refuses user-scoped SQL
  without `user_id = ?1` and binds the session user id as `?1`.
- Tests run every migration on Node's built-in SQLite (`node:sqlite`, no extra dependency).

## Decisions
- Plain SQL migrations for now; Drizzle (architecture §5.1) is deferred until the first
  repository code needs it, so no ORM dependency lands before it is used.
- Health database: every value column ends in `_enc` and must start with `f1.` (ciphertext
  from packages/crypto). A test fails if a new plaintext column is added.
- Audit database: triggers block UPDATE and DELETE. Retention will be handled by export
  plus a new database, not by deleting rows.
- v1 subscriptions: `trial | active | expired`, no renewal fields (no auto-renewal in v1).

## Not in this change
- D1 bindings in `wrangler.jsonc` and `wrangler d1 migrations apply` in CI: they need real
  database ids, so they come with the deploy setup.

## New dependency
- `@types/node` (dev only) for `node:sqlite` and `node:fs` types in tests.
