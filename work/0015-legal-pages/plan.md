# 0015 — Legal pages (draft)

`/dieu-khoan` (terms of use) and `/quyen-rieng-tu` (privacy policy), linked from the sign-in page (0014).

- Owner asked for an AI-drafted Vietnamese text; it is **not reviewed by a lawyer** and must not
  be treated as final. Each page shows a draft banner and is `noindex` until reviewed.
- Legal text lives in `apps/web/src/content/legal/*.md` (content, not UI strings); page chrome
  strings are in i18n (vi + en). Vietnamese text only for now; an English version is a follow-up.
- Testing phase (owner, 2026-12-13): MVP is not sold yet, only self and friends test it, so the
  owner-only gaps are filled with sample values marked `(giá trị mẫu)`; replace them before launch.
- Facts come from `docs/architecture.md` (sections 5–10). Owner-only facts (legal entity, contact,
  refund policy, notice periods, VAT, payment provider, data locations) are marked `[CẦN ĐIỀN]` /
  `[CẦN XÁC MINH]` and must be filled before launch.
- Sources checked: Law 91/2025/QH15 (Art. 4, 7, 9, 10, 20, 23), Decree 356/2025/ND-CP (Art. 4,
  sensitive data list incl. health status), Consumer Protection Law 19/2023/QH15 (Art. 23–28).

Risk: high (legal text, consent). No new dependencies. Test: both pages and bodies exist and
the sign-in page links to them.
