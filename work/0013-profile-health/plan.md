# 0013 — Profile, encrypted weigh-ins and weekly menu (read)

Risk: high (health data). Owner review requested.

- `GET/PUT /v1/me/profile` (hara-core): strict schema, 16+ check, upsert scoped by `forUser`.
- `PUT/GET/DELETE /v1/me/weigh-ins` (hara-health): value encrypted with the user's data key
  (created on first save, wrapped by `HEALTH_KEK`); needs an active `health_data` consent to
  save or read; deleting never needs consent. Audit records the action, never the value.
- `GET /v1/me/plans/:weekStart`: the week's menu with only the user's own or published
  library recipes. Building a menu waits for the recipe library (next PR).
- New config names: `HEALTH_DB` binding, `HEALTH_KEK` secret, `HEALTH_KEK_VERSION` var.

No new dependencies. Tests: session required, cross-origin write 403, unknown fields 422,
under-16 422, consent gate, ciphertext only at rest, no value in audit, user isolation,
revoke then delete, range validation, fail-closed 503, menu filtering.
