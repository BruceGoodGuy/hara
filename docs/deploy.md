# Đưa Hara lên Cloudflare (gói Free) — hướng dẫn từng bước

Hướng dẫn cho chủ dự án, chạy trên Windows bằng **Git Bash**, máy đã có Node 22 và pnpm.
Kết quả: web chạy ở `https://hara-web.<tên-miền-con>.workers.dev`, API `hara-api` không có
địa chỉ công khai, trình duyệt gọi nó qua `/api` của web (cùng một địa chỉ).

Mọi lệnh chạy ở thư mục gốc của repo, trên nhánh `main` mới nhất.

## 0. Chuẩn bị (một lần)

```bash
git pull
pnpm install
# Lối tắt cho wrangler (dán vào Git Bash; muốn giữ lâu thì thêm vào ~/.bashrc)
wr() { pnpm --filter @hara/api exec wrangler "$@"; }
# Nhập bí mật mà không để lại trong lịch sử lệnh: putsec TÊN rồi dán giá trị, Enter
putsec() { read -rsp "$1: " v; echo; printf '%s' "$v" | wr secret put "$1" --env production; }
# Tạo khóa ngẫu nhiên 32 byte (base64url)
newkey() { node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"; }
```

## 1. Tạo tài khoản Cloudflare

1. Đăng ký ở https://dash.cloudflare.com/sign-up, xác minh email. Gói Free là đủ, không cần thẻ.
2. Mở **Workers & Pages** một lần để Cloudflare hỏi và tạo tên miền con `*.workers.dev` của bạn.

## 2. Đăng nhập wrangler

```bash
wr login      # mở trình duyệt, bấm Allow
wr whoami     # phải thấy email và account của bạn
```

## 3. Tạo 3 cơ sở dữ liệu D1

```bash
wr d1 create hara-core --location apac
wr d1 create hara-audit --location apac
wr d1 create hara-health --location apac
```

Nếu wrangler hỏi có muốn tự thêm vào file cấu hình không, chọn **No**. Mỗi lệnh in ra một
`database_id`. Mở `apps/api/wrangler.jsonc`, trong khối `env.production` thay
`PASTE_HARA_CORE_ID`, `PASTE_HARA_AUDIT_ID`, `PASTE_HARA_HEALTH_ID` bằng 3 id đó.
Id không phải bí mật, có thể commit.

## 4. Tạo bảng (migration)

```bash
pnpm db:migrate:remote
```

## 5. Deploy API rồi web

```bash
pnpm deploy:api
pnpm deploy:web
```

API phải lên trước vì web gọi nó qua service binding. Lệnh thứ hai in ra địa chỉ web, dạng
`https://hara-web.<tên-miền-con>.workers.dev`. Mở địa chỉ đó: trang chủ và `/tinh-calo` chạy
được ngay. Đăng nhập cần thêm bước 6–7.

## 6. Bí mật bắt buộc cho đăng nhập

Bốn giá trị này luôn cần. Ba khóa ngẫu nhiên phải được **lưu vào trình quản lý mật khẩu** trước
khi nhập: Cloudflare không cho đọc lại bí mật, và mất `PII_KEY` hay `HEALTH_KEK` là mất khả năng
giải mã dữ liệu đã lưu.

| Tên | Giá trị |
|---|---|
| `APP_ORIGIN` | Địa chỉ web ở bước 5, không có `/` ở cuối |
| `EMAIL_HASH_KEY` | Một khóa từ `newkey` |
| `PII_KEY` | Một khóa khác từ `newkey` |
| `HEALTH_KEK` | Một khóa khác nữa từ `newkey` |

```bash
newkey            # chạy 3 lần, lưu 3 khóa vào trình quản lý mật khẩu
putsec APP_ORIGIN
putsec EMAIL_HASH_KEY
putsec PII_KEY
putsec HEALTH_KEK
```

Mỗi lần nhập bí mật, Cloudflare tự đưa API lên phiên bản mới, không cần deploy lại.

## 7. Chọn một cách đăng nhập (tùy chọn, cần dịch vụ ngoài)

### Cách A — Google

1. Ở Google Cloud Console tạo OAuth client loại **Web application**.
2. Authorized redirect URI: `<APP_ORIGIN>/api/v1/auth/callback/google`.
3. Khi ứng dụng còn ở trạng thái Testing, thêm Gmail của bạn vào danh sách Test users.
4. Nhập bí mật:

```bash
putsec GOOGLE_CLIENT_ID
putsec GOOGLE_CLIENT_SECRET
```

### Cách B — Link qua email (cần Turnstile và Resend)

1. Turnstile (miễn phí, trong Cloudflare dashboard): tạo widget, hostname là
   `hara-web.<tên-miền-con>.workers.dev`. Ghi lại Site key và Secret key.
2. Resend: tạo tài khoản và API key. Chưa có tên miền riêng thì dùng người gửi thử
   `Hara <onboarding@resend.dev>`; Resend chỉ cho gửi tới chính email đăng ký Resend, đủ để bạn tự thử.
3. Nhập bí mật và build lại web kèm Site key:

```bash
putsec TURNSTILE_SECRET
putsec RESEND_API_KEY
putsec EMAIL_FROM          # ví dụ: Hara <onboarding@resend.dev>
PUBLIC_TURNSTILE_SITE_KEY=<site-key> pnpm deploy:web
```

Lần deploy web sau này cũng phải có `PUBLIC_TURNSTILE_SITE_KEY=...` ở đầu lệnh, nếu không ô
xác minh biến mất và đăng nhập bằng email báo lỗi.

### Chạy tạm khi chưa có Google hay Resend

Thử toàn bộ luồng đăng nhập trên máy, link in ra terminal thay vì gửi email:

```bash
pnpm db:migrate:local
cat > apps/api/.dev.vars <<EOF
APP_ORIGIN=http://localhost:8787
EMAIL_HASH_KEY=$(newkey)
PII_KEY=$(newkey)
HEALTH_KEK=$(newkey)
EOF
pnpm dev:stack
```

Mở `http://localhost:8787/dang-nhap`, nhập email, rồi mở link trong dòng
`[local only] sign-in link:` ở terminal. `.dev.vars` đã nằm trong `.gitignore`, không commit nó.
Bản trên Cloudflare không bao giờ in link ra log: thiếu dịch vụ thì trả lỗi 503.

## 8. Thử đăng nhập

1. Mở `<APP_ORIGIN>/dang-nhap`, tích hai ô, chọn Google hoặc nhập email.
2. Sau khi đăng nhập, trang chuyển tới `/app`. Trang này chưa được làm nên báo 404, như vậy là bình thường.
3. Mở `<APP_ORIGIN>/api/v1/me`: thấy thông tin tài khoản là đã đăng nhập; báo 401 là chưa.

## Khi có lỗi

```bash
cd apps/api && pnpm exec wrangler tail --env production   # xem log API trực tiếp
```

- Lỗi 503 `not_configured`: thiếu một bí mật ở bước 6 hoặc 7.
- `wr` treo ở câu hỏi y/n trong Git Bash: chạy lại lệnh đó trong PowerShell
  (`pnpm --filter @hara/api exec wrangler ...`).
- Deploy web báo không tìm thấy service `hara-api`: chạy `pnpm deploy:api` trước.
