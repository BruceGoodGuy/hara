# 0014 — Sign-in page

`/dang-nhap`: email magic link and Google, using the API from 0010.

- Prerendered, `noindex`. The script is bundled (CSP `script-src 'self'` plus Turnstile).
- Asks for age 16+ and terms on the form; passes them to the magic-link request and to the
  Google URL (only used when the account is new).
- Turnstile renders only when `PUBLIC_TURNSTILE_SITE_KEY` is set; the API fails closed
  outside local development.
- Messages come from i18n; URL and API values are mapped to known keys and shown with
  `textContent`, never as HTML.
- Links to `/dieu-khoan` and `/quyen-rieng-tu`: these pages must exist before launch
  (owner writes the legal text).

No new dependencies. Tests for the pure helpers in `src/lib/signin.ts`.
