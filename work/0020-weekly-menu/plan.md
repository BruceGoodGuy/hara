# 0020 — Thực đơn tuần

**Tóm tắt cho chủ dự án:** trang `/app/tuan` (tab Tuần) lên thực đơn 7 ngày
từ 153 món trong kho, chia khẩu phần để mỗi ngày sát calo và đạm. Toàn bộ tính trên trình duyệt bằng
`@hara/core`, không gọi API, không lưu gì. Lưu tuần vào tài khoản để làm sau, khi đăng nhập chạy.

risk: high (lọc theo bệnh là dữ liệu sức khỏe, dù không rời máy) · size: M

Owner go-ahead: 2026-12-13 06:54Z in the main chat ("làm hết các task"). Merge waits for the owner.

Files
- `packages/core/src/menu.ts` (new): `planWeek()` pure planner; `src/index.ts` export.
- `packages/core/test/menu.test.ts` (new).
- `packages/library/src/index.ts`: `menuDishes` adapter. `test/library.test.ts`: quality check on real dishes.
- `apps/web/src/lib/menu.ts` (new): form reading, planner call, ingredient grams, calculator query.
- `apps/web/src/pages/app/tuan.astro` (new): the Week tab, standalone until 0019 app screens adds the app layout;
  that work keeps `src/lib/menu.ts` and moves this page's render code into its screen. `/app` itself is built there. `src/styles/global.css`: menu styles.
- `apps/web/src/pages/tinh-calo.astro`: button to the menu with the computed numbers.
- `apps/web/src/layouts/Base.astro`: nav link. `src/i18n/{vi,en}.json`: strings.
- `apps/web/package.json` + lockfile: workspace dependency `@hara/library` (no new third-party package).
- `apps/web/test/menu.test.ts` (new).

AI defaults to review (also in `menu.ts` header): meals B/L/D plus a snack from 2,400 kcal;
lunch and dinner are one bowl or main + soup/side + rice; no repeat of a main within the week;
8 candidate days tried, best kept.

Amendment (2026-12-13, after 0019 app screens merged): `apps/web/src/app/hara-app.js` gets one row on the
Tuần screen that opens `/app/tuan`. Replacing that screen's sample week with `planWeek()` is a later change.

Out of scope: saving to D1 / plans API, shopping list for the week, swap one dish, cooking style filter.
