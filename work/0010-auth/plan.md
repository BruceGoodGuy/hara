# 0010 — Sign-in implementation (follows work/0006-auth)

Risk: **high** (sign-in, sessions, personal data). Owner review required before merge.

## Deviation from the approved 0006 plan
0006 chose Better Auth and named an in-house fallback. This change uses the fallback because
0006 also requires the email to be stored encrypted and looked up by a keyed hash. Better
Auth keeps a plain `email` column and queries it directly, so meeting that rule would mean
patching its adapter. The in-house version is about 400 lines, has no new runtime
dependency, and has tests for AC1 to AC8. Its API is the one 0006 specified.

## What it does
- `POST /v1/auth/magic-link`: Origin check, Turnstile, under-16 refused before anything is
  stored, a limit of 5 per email per 15 minutes, a 256-bit single-use token (only its SHA-256
  is stored), and the link bound to the requesting browser through a `__Host-hara_link` cookie.
  The answer is the same whether or not the account exists.
- `GET /v1/auth/magic-link/verify`: one atomic `UPDATE ... RETURNING` makes the link single-use
  and checks expiry. It creates the user and the terms consent on first sign-in.
- `GET /v1/auth/google` and `/callback/google`: state plus PKCE (S256) in a `__Host-` cookie.
  Only a verified Google email counts. A new account needs the sign-up answers.
- Sessions: a random id in `__Host-hara_session` (HttpOnly, Secure, SameSite=Lax), stored as a
  hash, 30-day sliding expiry that renews at most once a day. Logout and logout-all delete rows.
- `GET /v1/me`, `GET /v1/consents`, `PUT /v1/consents/{health_data|ai_processing|marketing}`.
  All read the user from the session, never from the request.
- Audit events go to hara-audit with hashed IPs and no email or token.
- Missing email or Turnstile configuration fails closed (503) outside local development.
  Locally, the link is printed to the dev console.

## Secrets (names only)
`EMAIL_HASH_KEY`, `PII_KEY` (32-byte base64url each), `TURNSTILE_SECRET`, `RESEND_API_KEY`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Vars: `APP_ORIGIN`, `EMAIL_FROM`, `TERMS_VERSION`.

## Not in this change
D1 bindings and secrets in wrangler (deploy setup), the sign-in page, a per-IP edge rate-limit rule,
and mobile bearer tokens.
