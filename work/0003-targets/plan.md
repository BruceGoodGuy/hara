# Plan — 0003 Daily targets and adaptive maintenance (packages/core)

**Tóm tắt cho chủ dự án:** Viết phần tính BMR, mức duy trì, calo và macro theo mục tiêu,
sàn calo, kiểm tra macro tự đặt, và vòng hiệu chỉnh hằng tuần (tối đa ±150 kcal). Code
thuần, chạy được ở cả API và trình duyệt; 20 test theo số liệu trong kế hoạch sản phẩm.

risk: medium (numbers users rely on) · size: S · approved scope: architecture approved 2026-12-12

## Rules implemented (from the product plan)
| Rule | Value |
|---|---|
| BMR | Mifflin–St Jeor; Katch–McArdle when a trusted body-fat % is given |
| Activity factors | 1.45 / 1.6 / 1.8 / 2.1 (FAO/WHO/UNU ranges; row values AI) |
| Goals → phase | lose, cut_preserve → cutting; maintain; muscle, gain → bulking |
| Cutting | deficit = weight × rate (default 0.5 %/week, max 1 %) × 7,700 / 7 |
| Bulking | +10 % (muscle), +15 % (gain, AI midpoint of 10–20 %) |
| Protein | cutting 2.2 g/kg (no body fat, AI) or 2.3 / 2.8 g/kg lean mass; otherwise 1.8 g/kg; doctor override |
| Fat / carbs / fiber | 25 % of kcal / remainder / 14 g per 1,000 kcal |
| Floor | max(BMR, 1,500 male / 1,200 female); custom targets below it are refused |
| Safety | under 16 refused; weight-loss goals refused when safety answers block them |
| Adaptive | EWMA weight trend; maintenance from intake and trend; weekly step ≤ 150 kcal, no change inside band, never below floor |

## Tests
`packages/core/test/targets.test.ts`, `packages/core/test/adaptive.test.ts` (20 cases, worked
examples from the plan such as 70 kg at −0.5 %/week → 385 kcal/day).

## Security checklist
- [x] Pure functions, no I/O, no personal data stored
- [x] Inputs range-checked; errors carry stable codes

## Open (needs owner input later)
- Bulking surplus for "gain" (15 %) and protein for "cut_preserve" with known body fat (2.8 g/kg lean mass) are AI choices inside the cited ranges.
