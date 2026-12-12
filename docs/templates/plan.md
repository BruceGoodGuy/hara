# Plan — NNNN <short title>

**Tóm tắt cho chủ dự án (Vietnamese, ≤5 lines):** …

risk: low | medium | high · estimated size: S | M | L

## Approach
<2–6 sentences.>

## Files to add / change
| Path | Change |
|---|---|

## API contract changes
<Endpoints, schemas, backward compatibility. "None" if none.>

## Data / migrations
<Tables, columns, expand→contract steps, backfill. "None" if none.>

## Tests (written first)
| AC | Test file | Type (unit/api/e2e/persona) |
|---|---|---|

## Security checklist
- [ ] User scope from session on every query
- [ ] Inputs validated (Zod), unknown fields rejected
- [ ] No personal or health data in logs, KV or AI prompts beyond what is listed here
- [ ] Health data via `packages/crypto`; audit events for read/export/delete
- [ ] New secrets listed by name only: …
- [ ] New dependencies with reason: …
- [ ] Rate limit / quota impact: …

## Rollout and rollback
<Feature flag? Migration order? How to undo.>

## Amendments
<Empty at approval time.>
