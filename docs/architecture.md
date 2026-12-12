# Hara — Technical Architecture (v0.1, proposal)

Status: **Approved by the owner on 2026-12-12**, with one change: launch on the
Cloudflare **Free** plan (see section 16). Last updated: 2026-12-12.

Hara is a paid, Vietnamese-first meal-planning web app. Each day it gives a person
recipes that hit their calorie and macro targets using ingredients they can buy
locally, explains how to cook them, adapts the targets from morning weigh-ins
(adaptive TDEE), builds a shopping plan from prices the person enters, and uses AI
to generate new recipes within a strict per-user cost cap. It starts as a web PWA;
native mobile apps come later and must reuse the same backend API.

This document explains what we build, on which Cloudflare products, and why.
Section 15 lists the decisions that need the owner's approval.

---

## 1. Goals and non-goals

| Goal | What it means in practice |
|---|---|
| SEO | Public recipe and guide pages are server-rendered HTML with structured data, fast on mobile. |
| Speed | Pages served from Cloudflare's edge; app shell cached; p75 LCP under 2.0 s on a mid-range Android on 4G. |
| Caching | Public content cached at the edge; private data never cached by shared caches. |
| Stability | No single always-on server; managed data stores with point-in-time recovery; gradual deploys with rollback. |
| Security (top priority) | Health data treated as sensitive personal data; encrypted at the application layer; separate consent; full audit trail; OWASP ASVS Level 2 as the target. |
| Separate API | A versioned HTTP API (`/v1`) with a published contract, usable by the web app now and a mobile app later. |
| Low cost | Run on the Workers Paid plan for the first thousands of users; AI cost capped per user and per app. |

Non-goals for v1: native apps, Apple Health / Health Connect (need a native app),
multi-region data residency controls, public user-generated recipes.

---

## 2. System overview

```
                         ┌──────────────────────── Cloudflare edge ─────────────────────────┐
 Browser / PWA  ──HTTPS──► WAF + Bot mgmt + rate-limit rules + Turnstile (forms)            │
                         │        │                                                         │
                         │        ▼                                                         │
                         │  hara-web (Worker, Astro 7)                                      │
                         │   • static assets (hashed, immutable)                            │
                         │   • SSR public pages (recipes, guides) + edge cache              │
                         │   • app shell for /app/* (client-side islands)                   │
                         │   • /api/* ──Service Binding (in-process RPC)──┐                 │
                         │                                                 ▼                 │
 Mobile app (later) ─────────────────────────────HTTPS api.hara.<tld> ► hara-api (Worker, Hono)
                         │                                                 │  /v1 REST + OpenAPI
                         │      ┌───────────────┬──────────────┬──────────┼────────────┐     │
                         │      ▼               ▼              ▼          ▼            ▼     │
                         │   D1 core        D1 health      D1 audit    KV config   Durable   │
                         │  (users, plans,  (encrypted    (append-     (flags,     Objects   │
                         │   recipes,       weigh-ins,     only)        lookups)   (quota,   │
                         │   prices)        conditions,                            budget)   │
                         │                  tokens)                                         │
                         │      R2 (photos, share cards, exports, backups)                  │
                         │      Queues ──► hara-jobs (Worker): AI jobs, email, sync,       │
                         │                 exports/deletes, share-card rendering, backups  │
                         │      AI Gateway ──► Anthropic / OpenAI                           │
                         └──────────────────────────────────────────────────────────────────┘
 External: Google OAuth · email provider (magic links) · intervals.icu API · payment gateway
```

Three Workers, one repository:

| Worker | Role | Public? |
|---|---|---|
| `hara-web` | Astro site: public SEO pages, PWA shell, the `/api/*` proxy to the API for the browser | Yes, `hara.<tld>` |
| `hara-api` | The only service that touches data stores and third-party APIs. Versioned contract. | Yes, `api.hara.<tld>` (for mobile); the web app reaches it through a Service Binding |
| `hara-jobs` | Queue consumer + Cron Triggers for slow or batch work | No |

Why a separate API Worker rather than Astro API routes: the mobile app needs the
same endpoints, the API gets its own deploy cadence, permissions and tests, and the
web Worker holds no database bindings at all, which shrinks what an XSS or SSR bug
can reach.

---

## 3. Frontend (`apps/web`)

**Astro 7 with `@astrojs/cloudflare` (adapter v15) on Workers, Preact islands.**

- Public pages (`/`, `/cong-thuc/<slug>`, `/huong-dan/<slug>`, `/en/...`) are
  server-rendered or prerendered at build time. Recipe pages emit `Recipe`
  JSON-LD (schema.org), Open Graph tags, canonical and `hreflang` (vi default, en).
- The logged-in app (`/app/*`) is one Preact island tree with a small client
  router. It talks only to `/api/*` on the same origin.
- PWA: web app manifest, a service worker that pre-caches the app shell and
  caches today's menu and recipes for offline cooking (cook mode works without
  network). No sensitive data in the service-worker cache except today's menu.
- Styling follows the design tokens from the Figma file (v2 "steel tray / blue-rim
  enamel" direction). Dish images are SVG composed from ingredient icons (zero
  image cost).
- Bindings in Astro 6+ come from `import { env } from 'cloudflare:workers'`; the
  web Worker only gets: `API` (service binding), `ASSETS`, and a KV namespace for
  feature flags.

Why Astro: content-heavy public pages ship zero JS by default (best for SEO and
Core Web Vitals), islands give us interactivity only where needed, first-class
Cloudflare adapter, and the owner already uses Astro. Alternatives considered:
React Router 7 / Next.js via OpenNext (heavier client bundles, more runtime
surface), SvelteKit (good, but smaller ecosystem for our needs).

---

## 4. Backend API (`apps/api`)

**Hono on Workers, TypeScript strict, Zod schemas, OpenAPI 3.1 generated from code
(`@hono/zod-openapi`).**

- Base path `/v1`. Breaking changes go to `/v2`; `/v1` keeps working for at least
  6 months after a mobile release depends on it.
- The contract lives in `packages/contract` (Zod schemas + generated OpenAPI +
  generated typed client). Web and the future mobile app import the client.
- Error format: RFC 9457 `application/problem+json` with a stable `code`.
- Idempotency: every POST that creates or charges something accepts an
  `Idempotency-Key` header, stored 24 h.
- Pagination: cursor-based. Times in UTC ISO-8601; the user's time zone stored on
  the profile (`Asia/Ho_Chi_Minh` default).
- Domain logic (TDEE, macro targets, adaptive TDEE, menu solver, portion scaling,
  shopping list) lives in `packages/core` as **pure functions with no I/O**, unit
  tested with fixtures. AI never produces the numbers the user relies on: AI
  output is parsed, validated, and every calorie/macro value is recomputed by
  `packages/core` from the ingredient database.

Main resources (v1 draft):

| Resource | Endpoints (examples) |
|---|---|
| Session | `POST /v1/auth/magic-link`, `GET /v1/auth/callback/google`, `POST /v1/auth/logout` (handled by the auth library) |
| Me / profile | `GET/PATCH /v1/me`, `DELETE /v1/me` (account deletion, async) |
| Consents | `GET /v1/consents`, `PUT /v1/consents/{purpose}` |
| Health | `GET/POST /v1/health/weigh-ins`, `GET/PUT /v1/health/conditions`, `DELETE /v1/health` (delete all health data only) |
| Targets | `GET /v1/targets`, `POST /v1/targets/recalculate` |
| Plans | `GET /v1/plans/current`, `POST /v1/plans/{week}/rebuild` (quota) |
| Recipes | `GET /v1/recipes/{id}`, `POST /v1/recipes/generate` (quota), `GET /v1/recipes?query=` |
| Logs | `POST /v1/logs` (eaten/quick add), `GET /v1/logs?date=` |
| Shopping | `GET /v1/shopping?week=`, `PUT /v1/prices/{ingredientId}` |
| Integrations | `POST /v1/integrations/intervals/connect`, `DELETE ...` |
| Billing | `GET /v1/billing`, `POST /v1/billing/checkout`, `POST /v1/webhooks/payments/{provider}` |
| Quota | `GET /v1/quota` (what is left this week / month) |

---

## 5. Data

### 5.1 Stores

| Store | Holds | Why this product |
|---|---|---|
| **D1 `hara-core`** | users, auth tables, profiles (non-health), consents, plans, menus, logs, shared recipe library, ingredients, user prices, subscriptions | Relational, SQL, 10 GB per database on Paid, 30-day Time Travel point-in-time restore ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/)) |
| **D1 `hara-health`** | weigh-ins, body measurements, health-condition tags, intervals.icu tokens — every sensitive column encrypted at the application layer | Separate database = separate binding, separate backup and delete path, required by the separate-consent rule for sensitive data |
| **D1 `hara-audit`** | append-only audit events | Kept apart so application bugs that delete user rows cannot erase the trail; exported to R2 once R2 is enabled (section 16) |
| **Durable Objects** | `UserQuota` (one per user: AI counters, weekly rebuilds, monthly new dishes, VND spent), `AppBudget` (one global: app-wide AI spend) | Strongly consistent single-writer counters. Cloudflare recommends Durable Objects over the rate-limit binding for strict quotas ([rate-limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)) |
| **KV** | feature flags, app config, public lookup caches (ingredient list snapshot) | Read-heavy, eventually consistent data only. Never health data. |
| **R2** | meal photos (for AI recognition, deleted after 30 days), share-card PNGs, data exports (signed URL, expires in 24 h), encrypted backups | Zero egress fees ([R2 pricing](https://developers.cloudflare.com/r2/pricing/)) |
| **Queues** | `ai-jobs`, `email`, `sync`, `exports`, `deletions` | Retries + dead-letter queues for anything slow or external |

ORM and migrations: **Drizzle ORM** with SQL migration files checked into
`packages/db/migrations`, applied by CI with `wrangler d1 migrations apply`.
Destructive migrations (drop/rename column, drop table) use expand → migrate →
contract across two releases and are always a high-risk change (see harness).

Location: D1 primary with location hint `apac` (closest to Vietnam). D1 offers only
`eu`, `us` and `fedramp` jurisdictions, none in Vietnam
([D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/)).
See 9.8 for what that means legally.

### 5.2 Key tables (sketch)

```
users(id, email_hash, email_enc, created_at, locale, tz, status, deleted_at)
profiles(user_id, sex, birth_year, height_cm, activity, goal, cooking_level, budget_vnd, taste_json)
consents(user_id, purpose, version, granted_at, revoked_at, source)   -- purposes: terms, health_data, ai_processing, marketing
recipes(id, slug, status[draft|published], source[ai|editor], lang, steps_json, ingredients_json, macros_json, version, public)
ingredients(id, name_vi, name_en, kcal_100g, p, c, f, fiber, unit_rules_json, source_ref)
plans(id, user_id, week_start, targets_json, created_by[code|ai], rebuilds_used)
menu_items(plan_id, day, meal, recipe_id, portion_factor)
logs(id, user_id, ts, recipe_id|null, quick_json, kcal, p, c, f)
prices(user_id, ingredient_id, vnd_per_unit, updated_at)
subscriptions(user_id, provider, status, current_period_end, trial_end, external_ref)
-- hara-health (all *_enc columns AES-256-GCM, per-user key)
user_keys(user_id, wrapped_dek, kek_version, created_at)
weigh_ins(id, user_id, day, value_enc)
conditions(user_id, tags_enc, updated_at)
integration_tokens(user_id, provider, token_enc, scopes, expires_at)
-- hara-audit
audit_events(id, ts, actor_type, actor_id, action, target, ip_hash, ua_hash, request_id, meta_json)
```

Every query in the repository layer takes `userId` from the verified session,
never from the request body. A shared helper refuses to run a user-scoped query
without it, and tests check cross-user access (IDOR) on every endpoint.

---

## 6. Auth and sessions

**Implementation: in-house** (`apps/api/src/auth/`), see
[ADR 0002](decisions/0002-in-house-auth.md). Emails are stored encrypted and looked up by
an HMAC, which off-the-shelf auth libraries do not support; the code is small and covered
by tests. Session ids, magic-link tokens and OAuth state are stored only as SHA-256 hashes.

| Topic | Decision |
|---|---|
| Sign-in methods | Email magic link (single use, 15 min, bound to the requesting browser via a short-lived cookie) and Google OAuth (authorization code + PKCE, `state` and `nonce` checked). No passwords. |
| Web session | Opaque session id in a `__Host-hara_s` cookie: `HttpOnly; Secure; SameSite=Lax; Path=/`. 30-day sliding expiry, rotated on sign-in and privilege change. Stored in D1 (no KV cache: the Free plan allows only 1,000 KV writes per day). |
| Why same-origin | The browser calls `hara.<tld>/api/*`; `hara-web` forwards to `hara-api` through a Service Binding. No CORS for the web app, no tokens in JavaScript. |
| Mobile (later) | Short-lived access token (15 min) + rotating refresh token (reuse detection revokes the family), stored in Keychain / Android Keystore. Same `/v1` endpoints. |
| CSRF | SameSite=Lax + `Origin` header check on every state-changing request + JSON-only bodies. |
| Abuse | Turnstile on the magic-link and sign-up forms; per-email and per-IP throttles; generic responses ("if this email can sign in, we sent a link"). |
| Age gate | 16+ question at sign-up; under-16 answers stop sign-up and store nothing. |
| Admin | `/admin` lives behind Cloudflare Access (Zero Trust) with Google + hardware-key 2FA, plus an `admin` role check in the API. |

Email for magic links: a transactional provider (Resend is the default proposal;
Cloudflare's own email sending is an option if available on the account). DKIM,
SPF and DMARC (`p=quarantine` then `reject`) on the sending domain.

---

## 7. AI: generation, quotas, cost cap

Flow for "generate a new dish" or "rebuild this week's menu":

1. API checks plan + consent (`ai_processing`), then asks `UserQuota` DO to
   **reserve** the estimated cost (tokens × price) and the relevant counter
   (3 rebuilds/week, 20 new dishes/month). Reservation fails → `429` with the
   reset date. `AppBudget` DO does the same against the app-wide monthly cap.
2. Code first: the menu solver in `packages/core` picks from the shared recipe
   library using the person's targets, budget, taste and avoid-list. AI is called
   only when the library has no fit, or to write a genuinely new dish.
3. Job is enqueued on `ai-jobs`; the user sees progress (polling or SSE).
4. `hara-jobs` calls the model through **Cloudflare AI Gateway** (logging, retries,
   provider fallback, analytics) with a provider adapter (Anthropic default,
   OpenAI as fallback), JSON-schema structured output, and no personal identifiers
   in prompts (no name, no email; ages rounded; condition tags only as needed).
5. Output is validated (Zod), ingredients mapped to the ingredient table,
   macros **recomputed in code**, health-condition rules applied in code (e.g.
   gout → low-purine filter), then stored in the shared library as `draft`
   (visible to the requester) and later `published` for reuse.
6. Real cost from the response's token usage is written back to `UserQuota`
   (reservation settled). Weekly menus for all users can run through the
   provider's Batch API from a Cron Trigger at off-peak, which costs 50% less.

Caps (from the product plan): hard cap 20,000 VND per paying user per month,
3,000 VND during the 3-day trial; app-wide monthly cap set in admin. When a cap is
hit only AI features pause; targets, saved menus, random dish swaps, portion edits
and the protein/budget solver keep working because they are code only.

AI Gateway's own spend limits are a backstop only: they are eventually consistent
(bursts can overshoot) and the feature is being replaced by "Policies"
([AI Gateway spend limits](https://developers.cloudflare.com/ai-gateway/features/spend-limits)).
The Durable Object reservation is the real control.

Prompt-injection stance: the model has no tools and no access to other users'
data; user free text (dish names, notes) is length-limited and quoted as data;
model output is never rendered as HTML and never trusted for numbers.

---

## 8. Caching

| Content | Rule |
|---|---|
| Hashed static assets (`/_astro/*`) | `Cache-Control: public, max-age=31536000, immutable` |
| Public recipe/guide pages | SSR, `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800`; cache key includes recipe `version`; publishing a new version changes the URL's ETag and purges by URL |
| Prerendered marketing pages | Built at deploy, served as static assets |
| App shell `/app/*` HTML | `no-cache` (revalidate) so deploys are picked up; assets immutable |
| API responses with user data | `Cache-Control: private, no-store`; `Vary: Cookie, Authorization` |
| Public API reads (`GET /v1/recipes/{id}` for published recipes) | `public, s-maxage=3600` |
| Service worker | App shell precache; today's menu + its recipes stale-while-revalidate; never caches `/api/me`, health or billing |
| AI | The shared recipe library *is* the AI cache. AI Gateway response caching stays **off** for personalized prompts. |

---

## 9. Security

Target: OWASP ASVS 4.0 Level 2 for the API, OWASP Top 10 covered by the checks
below. Everything here is enforced by code, config or CI, not by memory.

### 9.1 Edge
- Cloudflare WAF managed rules, Bot Fight Mode, rate-limiting rules on `/api/auth/*`,
  `/api/v1/*/generate`, `/api/v1/webhooks/*`.
- Turnstile on public forms (sign-up, magic link, contact).
- TLS 1.2+ only, HSTS with `includeSubDomains; preload`, Always Use HTTPS,
  DNSSEC on the zone.

### 9.2 Headers (set in `hara-web` middleware)
- `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'sha256-…' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`, plus Trusted Types once islands support it.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` (camera only on the meal-photo page), `Cross-Origin-Opener-Policy: same-origin`.

### 9.3 Application
- Zod validation on every input at the API boundary; reject unknown fields.
- Parameterized SQL only (Drizzle); a lint rule bans `sql.raw` outside migrations.
- Authorization in one place (policy helpers), deny by default, user scope from session.
- Webhooks: provider signature verified, timestamp window, idempotent by event id.
- File uploads: type sniffed, size-limited, EXIF stripped, stored in R2 under random keys, served only via short signed URLs.
- Outbound fetches only to an allow-list (AI Gateway, Google, intervals.icu, email, payment provider).

### 9.4 Health data (sensitive personal data)
- Separate consent purpose `health_data`, asked separately, with its own withdraw button; without it the app works with manual targets only.
- **Envelope encryption**: each user gets a random 256-bit data key (DEK); sensitive columns use AES-256-GCM via WebCrypto with the user id as associated data. DEKs are wrapped by a key-encryption key (KEK) kept in Workers Secrets / Secrets Store, with a `kek_version` for rotation.
- **Crypto-shredding**: "delete my health data" deletes the rows and the user's wrapped DEK, so copies inside D1 Time Travel and R2 backups become unreadable immediately, not after 30 days.
- Health data never goes to KV, logs, analytics or the AI prompt beyond the minimum tags needed; logs carry ids only.
- Every read/export/delete of health data writes an audit event.

### 9.5 Secrets
- Wrangler secrets / Secrets Store per environment; `.dev.vars` and `.env*` are git-ignored; gitleaks runs in CI and as a pre-commit hook.
- Cloudflare API tokens scoped per job (deploy token cannot read secrets; separate tokens for staging and production); GitHub environments hold them.
- Owner accounts (Cloudflare, GitHub, Google Cloud, payment, email, AI providers) use hardware-key or app-based 2FA.

### 9.6 Supply chain
- pnpm with lockfile, `minimumReleaseAge` for new versions, Renovate grouped weekly PRs, `pnpm audit` + OSV scan in CI, CodeQL/Semgrep on every PR, no postinstall scripts except allow-listed.

### 9.7 Audit, backup, recovery
- Audit events: sign-in/out, consent change, health read/export/delete, account deletion, admin actions, billing changes, quota overrides.
- Backups: D1 Time Travel (7 days on Free, 30 days on Paid) for point-in-time restore; once R2 is enabled, nightly `hara-jobs` export of the three D1 databases to an R2 bucket, encrypted, 35-day retention; quarterly restore drill into staging (documented runbook).
- Account deletion: soft-delete immediately (sign-out everywhere), hard-delete across D1/R2 within 7 days by the `deletions` queue, crypto-shred the DEK at once.

### 9.8 Legal (flag, not legal advice)
Vietnam's Personal Data Protection Law (Law 91/2025/QH15) and Decree 356/2025/ND-CP
treat health data as sensitive. Hara's data and AI providers are outside Vietnam,
so the cross-border transfer obligations (impact assessment dossier, notice to the
authority) need to be read from the source texts before launch. This is tracked as
an open item, not solved by architecture.

---

## 10. Payments (placeholder — provider not chosen)

The billing module is provider-agnostic: `subscriptions` table + a `PaymentProvider`
interface (`createCheckout`, `handleWebhook`, `cancel`).

Trial and renewal (owner decision, 2026-12-12): the 3-day trial needs **no card or
payment method**. When the trial or a paid month ends, access to paid features stops
and the person chooses to pay again; nothing renews automatically in v1. So v1 needs
only one-off payments (a payment link or QR per month); recurring tokenization is a
later option, not a requirement.

| Option | Recurring? | Notes |
|---|---|---|
| MoMo | Yes: subscription tokenization — first payment authorizes, merchant charges the token at each due date ([MoMo subscription API](https://developers.momo.vn/v3/docs/payment/api/wallet/subscription/)) | Large wallet share in Vietnam; needs a business merchant contract |
| VNPAY / ZaloPay | Token / auto-debit products exist (AI: verify current terms) | Card + bank + QR coverage |
| payOS (VietQR bank transfer) | No true auto-charge; monthly payment link + reminder | Very low fees, simplest start |
| Merchant-of-record (Paddle, Lemon Squeezy, Polar…) | Yes, card subscriptions | Handles tax/receipts abroad; card-only, VND support and payouts to Vietnam need checking |
| App stores (later) | Yes | Required for in-app purchase inside iOS/Android apps |

Recommendation (AI), updated for no auto-renewal: start with one-off payments
(payOS VietQR, or a MoMo one-time payment), add MoMo subscription only if the owner
later wants auto-renewal; re-evaluate when the mobile app ships.

---

## 11. Integrations

- **intervals.icu** (Garmin and other watches): OAuth app shared with Run Planner,
  scopes `ACTIVITY:READ, WELLNESS:READ`; tokens encrypted in `hara-health`; a
  `sync` queue pulls wellness (weight, resting HR) daily. Risk noted in the product
  plan: Garmin data via this route may be blocked; manual weigh-in is always
  available.
- **Google OAuth**: sign-in only (`openid email profile`).

---

## 12. Observability

- Workers Logs + Traces on all three Workers (structured JSON logs, `request_id`
  propagated web → api → jobs, no personal data in logs).
- Workers Analytics Engine for business metrics: AI tokens and VND per task,
  quota rejections, plan generation latency, conversion funnel.
- Alerts (Cloudflare Notifications → email): 5xx rate, queue DLQ growth, AppBudget
  > 70 % of the monthly cap, D1 errors, failed nightly backup.
- Real-user Core Web Vitals via Cloudflare Web Analytics (no cookies).

---

## 13. Environments and delivery

| Env | Where | Data |
|---|---|---|
| local | `wrangler dev` / Miniflare, local D1/KV/R2/Queues | Seed fixtures only |
| preview | A Worker preview version per PR (preview URL) | Shared `preview` D1 with synthetic data |
| staging | `staging.hara.<tld>`, behind Cloudflare Access | Synthetic data; restore drills land here |
| production | `hara.<tld>`, `api.hara.<tld>` | Real data |

Deploys use Workers Versions + gradual deployments (10 % → 50 % → 100 %) with an
automatic rollback if the 5xx rate or error logs pass a threshold. D1 migrations
run before the new version receives traffic and must be backward compatible with
the previous version.

CI/CD (GitHub Actions): see `docs/harness.md` §6 for the gate list.

---

## 14. Cost estimate (infrastructure + AI)

Prices from Cloudflare's pricing pages, read 2026-12-12
([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[R2 pricing](https://developers.cloudflare.com/r2/pricing/)). Exchange rate used in
the product plan: 26,250 VND/USD.

| Item | Included in Workers Paid ($5/month) | Hara at 1,000 paying users (AI estimate) |
|---|---|---|
| Workers requests | 10 M / month, then $0.30 per M | ~3–5 M → $0 |
| Workers CPU | 30 M CPU-ms, then $0.02 per M | well under → $0 |
| D1 | 25 B rows read, 50 M rows written, 5 GB | well under → $0 |
| Durable Objects | 1 M requests, 400k GB-s | ~0.5 M → $0 |
| KV | 10 M reads, 1 M writes | under → $0 |
| Queues | 1 M operations, then $0.40 per M | ~0.3 M → $0 |
| R2 | 10 GB-month, 1 M Class A, 10 M Class B free; $0 egress | under → $0 |
| **Cloudflare total** | | **≈ $5/month** (≈ 131,000 VND) |
| AI (product plan estimate) | | ~5,000 VND/user/month typical, hard cap 20,000 → ~5–20 M VND/month |
| Email, domain, payment fees | | email free tier likely enough at this size (AI: verify); domain ~yearly; payment fee per transaction depends on provider |

AI is by far the largest cost; the shared recipe library and code-first solver are
the main cost levers. Revenue at 1,000 users is 49 M VND/month.

---

## 15. Decisions (approved by the owner on 2026-12-12)

1. Stack: Astro 7 (web) + Hono (API) + in-house auth (ADR 0002) + D1/DO/KV/R2/Queues on Workers Paid.
2. Separate D1 databases for core, health and audit; per-user encryption keys with crypto-shredding.
3. Same-origin BFF for the web (service binding) and bearer tokens only for the future mobile app.
4. AI quota enforcement in Durable Objects with reserve-then-settle; Anthropic default, OpenAI fallback, both via AI Gateway.
5. Email provider for magic links (proposal: Resend).
6. Payment provider shortlist (proposal: MoMo subscription + payOS fallback) — needs a business merchant account, which only the owner can open.
7. Production release gate: auto-deploy after all checks for low/medium-risk changes; owner approval for high-risk ones (see harness §4).
8. Domain name (not chosen yet).

---

## 16. Free plan profile (launch configuration)

The owner chose to launch on the Workers **Free** plan. Free-plan limits below come
from Cloudflare's official pages, read 2026-12-12
([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
[AI Gateway limits](https://developers.cloudflare.com/ai-gateway/reference/limits/)).

| Product | Free limit | How Hara stays inside it | Upgrade trigger |
|---|---|---|---|
| Workers requests | 100,000 per day | Public recipe/guide pages are **prerendered to static assets** at build time, so reading them uses no Worker request. Only `/app` data calls and auth hit Workers. | Sustained > 70,000 requests/day |
| Workers CPU | **10 ms per request** (and per Cron run) | Keep each request small: no SSR for public pages, menu solver runs **in the browser** from `packages/core` (pure TypeScript) and the API only re-validates totals; AI calls wait on network (wall time), which does not count as CPU. CI runs a CPU budget test on hot endpoints. | Any endpoint that needs > 10 ms CPU at p99 |
| Subrequests | 50 per invocation | API batches D1 queries with `db.batch()` | Rarely an issue |
| Cron Triggers | 5 per account | Use 2: daily maintenance, weekly menu batch | Need more schedules |
| D1 | 500 MB per database, 10 databases, 5 M rows read and 100,000 rows written per day, 50 queries per invocation, Time Travel 7 days | Three databases (core, health, audit); indexes on every foreign key; writes are small | Any database > 400 MB, or > 70,000 writes/day |
| KV | 100,000 reads and 1,000 writes per day | Config and feature flags only (written rarely). No sessions in KV. | Need a write-heavy cache |
| Durable Objects | SQLite-backed only; 100,000 requests and 13,000 GB-s per day | Only `UserQuota` and `AppBudget`, called only on AI actions | > 70,000 AI-related calls/day |
| Queues | 10,000 operations per day (a message costs about 3: write, read, delete) | Only AI jobs and email; roughly 3,000 messages/day | More background work |
| AI Gateway | 10 gateways, 100,000 stored logs | One gateway; log metadata only | Need longer log retention |
| R2 | Has a free tier, but **not used at launch** (AI: enabling R2 asks for a payment method on the account, which conflicts with "free, no card"; verify in the dashboard) | No meal-photo uploads in v1; share cards are drawn in the browser (canvas) and downloaded/shared directly; no file exports beyond JSON download | Need photo recognition, server-side share images or off-database backups |
| Turnstile, WAF managed free ruleset, Cloudflare Access (≤ 50 users) | Free | Used as planned | — |

What changes versus sections 2–14 while on Free:

1. No R2: meal-photo recognition, server-rendered share cards and nightly R2 backups
   are postponed. Backups rely on D1 Time Travel (7 days) plus a weekly manual
   `wrangler d1 export` by the owner (runbook to be written).
2. Public pages are prerendered, not SSR + edge cache. Publishing new library recipes
   to public pages needs a rebuild/deploy (CI does it on merge; a daily rebuild is
   enough at launch).
3. The menu solver and portion scaling run client-side; the API recomputes and checks
   the totals before saving, so the client cannot store wrong numbers.
4. Sessions are read from D1 on each `/app` API call (one indexed row read).
5. Gradual deployments and Workers Versions are available on Free; preview URLs work.

Moving to Workers Paid ($5/month) lifts all the "upgrade trigger" limits at once and
needs no code change, only re-enabling the paid-only choices above.
