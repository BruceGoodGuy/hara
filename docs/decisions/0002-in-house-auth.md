# 0002 — In-house authentication instead of Better Auth

Status: accepted by the owner on 2026-12-12. Supersedes the auth library choice in ADR 0001.

## Context
Emails are personal data. Hara stores them encrypted (AES-256-GCM, `packages/crypto`) and
finds accounts by an HMAC of the normalised email. Better Auth expects a plaintext,
uniquely indexed email column, so using it would mean storing emails in clear text.

## Decision
Keep a small in-house module in `apps/api/src/auth/`: single-use magic links bound to the
requesting browser, Google OAuth with PKCE and state, opaque `__Host-` session cookies with
sliding expiry, `Origin` checks on state-changing requests, and versioned consent records.
Secrets, tokens and session ids are stored only as hashes; Turnstile and email sending fail
closed outside local development.

## Consequences
- No auth dependency to track, and all personal data stays encrypted at rest.
- We own the security of this code: every change to `apps/api/src/auth/` is high risk,
  needs tests for the case it touches and an owner review before merge.
- Mobile bearer tokens (refresh rotation, reuse detection) are still to be built here.
