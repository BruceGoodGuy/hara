# 0017 — Favicon

**Tóm tắt cho chủ dự án:** thêm biểu tượng trang (favicon) để hết lỗi 404 `/favicon.ico`.
Không đổi CSP: trang chưa tải font nào, nên lỗi font bị chặn đến từ tiện ích trình duyệt.

risk: low · size: S

- `apps/web/public/favicon.svg` (placeholder "H" mark until the brand icon exists), linked from every page.
- Test: `apps/web/test/favicon.test.ts` (file exists, every page links it).
- No CSP change: the site loads no web fonts or external CSS today; the blocked fonts in the
  owner's console come from code injected by a browser extension. `default-src 'self'` stays the fallback.
