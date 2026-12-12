# Plan — 0002 Monorepo scaffold, CI and security checks

**Tóm tắt cho chủ dự án:** Dựng khung repo (pnpm workspace) gồm API (Hono), web (Astro)
và gói tính toán thuần (core); thêm CI chạy kiểm tra kiểu, test, build, quét secret và
quét lỗ hổng thư viện. Chưa có dữ liệu người dùng, chưa deploy.

risk: low · size: S · approved scope: architecture approved by the owner on 2026-12-12

## Files
| Path | Change |
|---|---|
| `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc` | Workspace, strict TS, 7-day minimum release age, install-script allow-list |
| `apps/api/*` | Hono app: request id, security headers, `private, no-store` default, RFC 9457 errors, `GET /v1/health`; tests |
| `apps/web/*` | Astro 7 static site with the Cloudflare adapter, Vietnamese placeholder home page, `_headers` with CSP/HSTS |
| `packages/core/*` | Empty pure-logic package (filled by 0003) |
| `.github/workflows/ci.yml` | typecheck, test, build, gitleaks, `pnpm audit` |

## Tests
| AC | Test |
|---|---|
| Health endpoint returns ok + version | `apps/api/test/app.test.ts` |
| Unknown routes return problem JSON with request id | same |
| Security + no-store headers on API responses | same |
| 500 responses do not leak error messages | same |

## Security checklist
- [x] No bindings, data or secrets yet; no account ids in `wrangler.jsonc`
- [x] Telemetry from Astro and Wrangler disabled in CI
- [x] Dependencies installed by exact name; versions ≥ 7 days old; install scripts limited to esbuild, workerd, sharp

## Known gaps (follow-ups)
- `astro check` does not support TypeScript 7 yet (and failed with TS 6 here); `.astro` files are not type-checked until `@astrojs/ts-content-mapper` is set up.
- `@astrojs/cloudflare` resolved to v14 (v15 was newer than the 7-day window); upgrade later.
- GitHub Actions are pinned to major tags, not SHAs; add Renovate to pin.
