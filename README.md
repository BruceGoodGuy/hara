# Hara

Hara is a meal-planning web app for people in Vietnam who want to lose fat, build
muscle or eat well with a health condition. Every day it suggests recipes that hit
the person's calorie and macro targets using ingredients sold locally, shows how to
cook them step by step, adapts the targets from morning weigh-ins, and builds a
shopping list from prices the person enters.

> Status: **early development**. The architecture and workflow are approved; code
> arrives through small pull requests. Hosting starts on the Cloudflare Free plan.

## Documents

| Document | What it covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Technical architecture on Cloudflare: web, API, data, auth, AI quotas, caching, security, payments, cost |
| [docs/harness.md](docs/harness.md) | How AI agents build the app: requirements → plan → approval → tests → code → review → deploy |
| [docs/decisions/](docs/decisions/) | Architecture decision records |
| [docs/deploy.md](docs/deploy.md) | Step-by-step deploy to Cloudflare Free (Vietnamese, for the owner) |
| [AGENTS.md](AGENTS.md) | Short rules every coding agent follows (Claude Code reads it via CLAUDE.md) |

## Stack

- **Web:** Astro 7 on Cloudflare Workers, Preact islands, installable PWA
- **API:** Hono on Workers, versioned `/v1` REST with an OpenAPI contract (reusable by a future mobile app)
- **Data:** Cloudflare D1 (core, health — field-encrypted, audit), Durable Objects (AI quotas), KV, R2, Queues
- **Auth:** email magic link + Google sign-in (in-house, see `docs/decisions/0002-in-house-auth.md`)
- **AI:** Anthropic (default) or OpenAI through Cloudflare AI Gateway, with per-user cost caps

## Planned layout

```
apps/web  apps/api  apps/jobs
packages/core  packages/contract  packages/db  packages/crypto  packages/config
e2e/  docs/  work/
```

## Security

Health data is sensitive personal data. It is stored in a separate database,
encrypted per user, deletable on its own, and never logged. Report security issues
privately to the repository owner rather than opening a public issue.
