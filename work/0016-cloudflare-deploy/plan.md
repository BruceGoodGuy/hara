# 0016 — Cloudflare deploy config (Free plan)

**Tóm tắt cho chủ dự án:** thêm cấu hình để bạn tự deploy Hara lên Cloudflare gói Free bằng
wrangler, và hướng dẫn từng bước trong `docs/deploy.md`. Không đổi code đăng nhập, thanh toán
hay dữ liệu sức khỏe.

risk: medium · size: S

## Approach
- `hara-web` (new `apps/web/worker/`): serves the prerendered site from Workers Static Assets on
  `*.workers.dev` and forwards `/api/*` to `hara-api` over a service binding (same origin, as in
  architecture §3). Only `/api/*` runs Worker code (`run_worker_first`).
- `hara-api`: D1 bindings for core, audit and health (local ids at top level, owner's ids under
  `env.production`), `APP_ENV=production` there, no public URL.
- Root scripts: `deploy:api`, `deploy:web`, `db:migrate:local|remote`, `dev:stack`, `check:deploy`.
  Wrangler runs from `@hara/api` (no new dependency, lockfile unchanged).
- Build scripts drop the `VAR=x cmd` prefix so they run in pnpm's Windows shell; CI already sets
  both variables.
- `docs/deploy.md` is owner-facing and in Vietnamese at the owner's request.

## Files
| Path | Change |
|---|---|
| `apps/web/worker/index.ts`, `apps/web/worker/wrangler.jsonc` | new gateway Worker |
| `apps/web/public/.assetsignore` | never publish build internals |
| `apps/api/wrangler.jsonc` | D1 bindings, `env.production` |
| `apps/*/package.json`, `package.json` | scripts |
| `.github/workflows/ci.yml` | `pnpm check:deploy` dry run |
| `docs/deploy.md`, `README.md` | guide and link |

## API contract / data
None. Existing migrations are applied as they are.

## Tests
CI dry-runs both Worker configs (`pnpm check:deploy`) and checks `apps/web/dist/client/index.html` exists.

## Security checklist
- [x] No secret values in the repo; secret names only (from `apps/api/src/env.ts`).
- [x] API has no public URL; magic link is never logged outside `APP_ENV=local`.
- [x] No new dependencies.
