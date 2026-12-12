# Plan — 0005 Envelope encryption for health data (packages/crypto)

**Tóm tắt cho chủ dự án:** Thư viện mã hóa dữ liệu sức khỏe: mỗi người một khóa riêng,
khóa đó được bọc bằng khóa chủ nằm trong secret của Worker; xóa khóa riêng là mọi bản sao
(kể cả bản sao lưu) không đọc được nữa. Rủi ro cao: cần bạn duyệt lần hai trước khi merge.

risk: **high** (encryption, health data) · size: S

## Design
- AES-256-GCM via WebCrypto, random 96-bit IV per value.
- Associated data binds each ciphertext to `userId` + field name (blocks copy/paste between users or columns).
- Per-user DEK wrapped by the KEK (AES-256-GCM, AAD `["dek", userId]` (JSON)), with `kekVersion` for rotation; `rewrapDek` rotates without touching field ciphertexts.
- Versioned string formats `f1.` / `k1.` so the algorithm can change later.
- No keys or plaintext are logged or returned in errors.

## Tests (8)
Round trip; fresh IV; wrong user/field fails; tampering fails; unknown format rejected; wrong KEK/user cannot unwrap; rotation keeps data readable; wrong KEK size rejected.

## Owner actions at deploy time
- Generate one KEK per environment (`generateKekSecret()`), store it with `wrangler secret put HEALTH_KEK_V1`. Never commit it.

## Not in this PR
Database tables and API endpoints for health data (next PRs, also high risk).
