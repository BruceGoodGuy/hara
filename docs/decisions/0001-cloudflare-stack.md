# ADR-0001: Cloudflare-native stack with a separate API Worker

Date: 2026-12-12 · Status: accepted (2026-12-12); launch on the Free plan, see architecture §16

## Context
Hara needs SEO for public recipe pages, an app-like PWA, strong protection for health
data, a backend a future mobile app can reuse, and low running cost.

## Decision
Astro 7 on Workers for the web; Hono API Worker with a versioned `/v1` contract;
magic link + Google sign-in (in-house, superseded in part by ADR 0002); D1 split into core, health (field-encrypted) and
audit; Durable Objects for AI quotas and the app budget; KV for config; R2 for files
and backups; Queues + a jobs Worker for slow work; AI through AI Gateway.
Details: `docs/architecture.md`.

## Consequences
- One vendor for hosting and data; low fixed cost (~$5/month at launch scale).
- D1 has no Vietnam jurisdiction; cross-border transfer duties must be handled legally.
- SQLite semantics (D1) limit some query patterns; acceptable at our size (10 GB per database).

## Alternatives considered
- Next.js via OpenNext on Workers: heavier client bundles, larger runtime surface.
- Supabase/Postgres via Hyperdrive: richer SQL and row-level security, but a second
  vendor, an always-on database cost, and data outside Cloudflare's network.
