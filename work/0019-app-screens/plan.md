# 0019 — Every prototype screen in the web app

**Tóm tắt cho chủ dự án:** đưa toàn bộ màn hình của bản mẫu đã duyệt vào web dưới /app, dùng dữ liệu mẫu
cho tới khi API có dữ liệu thật. Không lưu dữ liệu sức khỏe, không thu tiền, không đổi đăng nhập.

risk: medium · size: L · split into 3 PRs

Owner ask: 2026-12-13 06:56Z "đưa hết thiết kế vào web".

## PR A — app shell + main tabs
- `src/layouts/App.astro`: app header, bottom tabs on phones (Hôm nay, Tuần, +, Sổ tay, Tôi), sidebar from 960px.
- `src/styles/app.css`: prototype components (cards, list rows, chips, tray macro view, sheets as `<dialog>`).
- `src/app/sample.ts`: one demo persona and week, labelled on screen as sample data.
- `src/app/plate.ts`: the prototype's dish composer ported to TypeScript (ingredient icons, plates).
- Pages: `/app` (Hôm nay), `/app/tuan` (Tuần), `/app/so-tay` (Sổ tay), `/app/toi` (Tôi).

## PR B — cooking and shopping
- `/app/mon/[id]` (công thức, đổi số hộp), `/app/nau/[id]` (nấu từng bước, hẹn giờ),
  `/app/di-cho` (danh sách đi chợ), `/app/cho-quanh-nha`, sheets: thêm nhanh, khẩu vị, đổi món, chấm món, giải thích từ.

## PR C — onboarding, plan, progress
- `/bat-dau` 10 steps (UI only; the health step saves nothing until the health-data API and its review exist),
  `/app/goi` (gói tháng, dùng thử 3 ngày), `/app/luot-dung`, `/app/xu-huong`, `/app/chia-se`, `/app/macro`,
  `/app/du-lich`, `/app/kien-thuc`; sheets: cân buổi sáng, thông báo, cài app, xoá tài khoản.

## Rules
- Strings in `i18n/{vi,en}.json`; numbers from `packages/core` where it has them, else sample data marked as such.
- No new dependency, no CSP change, no inline scripts.
- The weekly-menu thread owns the menu generator in `packages/core` and wires real data into `/app` and `/app/tuan`;
  this work only builds the UI around it.

## Not in scope
Saving profile or health data, payments, sign-in gating of /app, English routes.

## Amendment, 2026-12-13

- One PR instead of three. Hand-porting every prototype screen into Astro components would take far longer than the owner asked for ("đưa hết thiết kế vào web", "Tự handle"), so `/app` adopts the prototype's own renderer (`src/app/hara-app.js`, `src/styles/app.css`) as a bundled module.
- Exception to "UI strings only in i18n json": the app screens keep the prototype's built-in vi/en strings until the screens read real data from the API. The page shell (title, home link, noscript) uses i18n keys. Remove this exception when each screen is rebuilt on the API.
- Everything runs on sample data. The page is `noindex` and labelled "Bản thử nghiệm, dữ liệu mẫu". It makes no network calls (test), and stores only lang, theme, view, taste and favourites in localStorage (test). No health data is stored or sent.
- Removed from the prototype: the design-notes panel and browser chrome. "Đăng nhập" buttons go to `/dang-nhap`.
- At ≥980px the device frame is dropped and the app fills the window; below that it fills the phone screen.
- Landing CTA "Bắt đầu" now opens `/app#ob` (onboarding).
- Checked: every screen renders and 177 in-screen buttons click without errors in jsdom against the built page.
- Overlap: the weekly-menu work also plans an `/app` page. Whichever lands second should build on this one.
