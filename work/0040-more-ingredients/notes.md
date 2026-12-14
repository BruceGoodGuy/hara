# Notes 0040

- 2026-12-14: 69 ingredients generated straight from the SR Legacy CSV the owner supplied; import:usda shows 0 DIFF, 0 NOT FOUND. tapioca_pearl dropped: same USDA entry as the existing tapioca row.
- 190 dishes; 570 unique ids. All tests and typecheck pass.
- Blocked: no public copy of Bảng thành phần thực phẩm Việt Nam (Viện Dinh dưỡng) to check values; ingredients listed in plan.md stay out until a checkable source exists.
- Next: PR, CI, owner merges on GitHub. Deploy `pnpm deploy:web && pnpm deploy:api`, no migrate or seed.
