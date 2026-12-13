# 0018 — Web design from the approved prototype

The deployed site works but shows unstyled HTML. Apply the approved Hara design
(Figma "Hara", prototype v2 "Khay inox / men viền xanh", approved 2026-12-12) to the public pages.

Acceptance criteria
- Every public page (/, /tinh-calo, /dang-nhap, /dieu-khoan, /quyen-rieng-tu) uses one shared layout:
  header with the approved logo (enamel bowl, blue rim) and wordmark, footer with legal links.
- Design tokens from the prototype: light and dark colours, cobalt accent, Inter Tight for UI,
  Barlow Condensed for numbers. Fonts are self-hosted (served from our own origin); CSP unchanged.
- Landing page follows the prototype welcome screen: plate illustration, headline, three benefits,
  how it works, the approved plan (49.000 đ/tháng, 3-day trial, no card), links to sign-up and calculator.
- Favicon is the approved logo mark.
- Sign-in and calculator behaviour unchanged (scripts, form names, ids, API calls stay as they are).
- UI strings only in i18n/{vi,en}.json.
