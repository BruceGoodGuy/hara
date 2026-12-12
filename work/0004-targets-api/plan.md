# Plan — 0004 Target preview endpoint

**Tóm tắt cho chủ dự án:** Thêm API `POST /v1/targets/preview` để màn hình đăng ký tính
calo và macro trước khi có tài khoản. Không lưu gì, kiểm tra dữ liệu chặt, có test.

risk: medium · size: S

## Files
| Path | Change |
|---|---|
| `apps/api/src/routes/targets.ts` | Zod-validated (strict) endpoint calling `@hara/core` |
| `apps/api/src/app.ts` | Mount under `/v1/targets` |
| `apps/api/test/targets.test.ts` | 5 tests |

## Security checklist
- [x] No storage, no sign-in, no personal data logged
- [x] Unknown fields rejected; ranges checked; JSON only; field names (not values) in errors
- [ ] Edge rate-limit rule for `/v1/targets/preview` — set in the Cloudflare dashboard at deploy time (owner)

## Notes
- Worker bundle is ~139 KiB gzipped, mostly Zod 4. If cold-start CPU nears the Free 10 ms limit, switch to `zod/mini`.
