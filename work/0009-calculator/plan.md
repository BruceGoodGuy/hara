# 0009 — Public calorie calculator page

Risk: low (public page, no account, nothing stored or sent; the calculation runs in the browser).

## Scope
- `apps/web/src/pages/tinh-calo.astro`: prerendered form plus a small script that calls
  `computeTargets` from `@hara/core`. Results are written with `textContent` only.
- Safety: the form asks whether the person is pregnant or breastfeeding, has had an eating
  disorder, or was told by a doctor not to lose weight. If ticked, weight-loss goals are refused.
  Under-16s are refused (same rules as the API).
- `apps/web/src/i18n/{vi,en}.json` and `t()`: first UI strings, per AGENTS.md. A test checks
  both files have the same keys.
- `astro.config.mjs`: `assetsInlineLimit: 0` so Astro never inlines scripts, which the CSP
  (`script-src 'self'`) would block.
- Link from the home page.

## Not in this change
- `/en/` version of the page, styling from the Figma design, JSON-LD.
