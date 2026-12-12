# Plan — 0006 Sign-in, sessions and consent

> Superseded: the owner chose in-house auth on 2026-12-12 (see docs/decisions/0002-in-house-auth.md). Kept for history.

**Tóm tắt cho chủ dự án (≤5 dòng):** Thêm đăng nhập bằng link email và Google bằng thư viện
Better Auth trên D1, cookie phiên `__Host-` an toàn, giới hạn số lần gửi link, Turnstile,
ghi đồng ý và nhật ký kiểm tra. Rủi ro cao: duyệt kế hoạch này trước, rồi duyệt lần hai
trước khi merge code. Không cần thẻ, không cần deploy.

risk: high · size: M

## Approach
Better Auth with the magic-link plugin and Google provider, on D1 through Drizzle. Verify at
the start that the current Better Auth release runs on Workers with D1 inside the Free plan's
10 ms CPU limit (measure the session check). If it does not fit, fall back to a small in-house
implementation (opaque session ids, hashed one-time tokens, Arctic for Google OAuth) with the
same API and tests.

## Files to add / change
| Path | Change |
|---|---|
| `packages/db/` (new) | Drizzle schema + migrations: users, sessions, verifications, accounts, consents; audit_events in a separate D1 |
| `apps/api/src/auth/*` | Auth config, routes under `/v1/auth/*`, session middleware, consent endpoints |
| `apps/api/src/audit.ts` | Insert-only audit writer (hashed email/IP) |
| `apps/api/wrangler.jsonc` | D1 bindings (ids filled by the owner at deploy), Turnstile + Google + email vars as secrets by name only |
| `apps/web/src/pages/dang-nhap.astro` | Sign-in page (prerendered) with Turnstile |
| `apps/api/test/auth/*` | Tests for AC1–AC8 with Miniflare D1 |

## API contract changes
`POST /v1/auth/magic-link`, `GET /v1/auth/magic-link/verify`, `GET /v1/auth/google`, `GET /v1/auth/callback/google`, `POST /v1/auth/logout`, `POST /v1/auth/logout-all`, `GET /v1/me`, `GET /v1/consents`, `PUT /v1/consents/{purpose}`.

## Secrets (names only; values set by the owner)
`AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TURNSTILE_SECRET`, `RESEND_API_KEY`, `EMAIL_HASH_KEY`.

## Tests (written first)
One or more tests per AC (AC1–AC8), plus: cookie flags (`__Host-`, HttpOnly, Secure, SameSite=Lax), Origin check on POST, session rotation on sign-in, IDOR check on `/v1/me`, CPU timing check for the session middleware.

## Security checklist
- [ ] Tokens stored hashed; single use; 15-minute expiry; bound to the requesting browser
- [ ] Generic responses; per-email and per-IP throttles; Turnstile on link requests
- [ ] Email stored encrypted; lookup by keyed hash (HMAC) so the raw email is not an index
- [ ] No email or token in logs; audit events with hashed identifiers
- [ ] New dependency: `better-auth` (and `drizzle-orm`, `drizzle-kit`) — reason above; ≥ 7 days old

## Rollout and rollback
Nothing is deployed by this PR. Migrations are new tables only (no destructive change).
