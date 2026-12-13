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

## 6. Nhập 4 bí mật (secret) cho API

**Bí mật là gì:** là giá trị cấu hình mà API đọc lúc chạy nhưng không nằm trong code (khóa mã
hóa, địa chỉ web). Bạn gửi chúng lên Cloudflare bằng `wrangler secret put`. Cloudflare cất chúng
và không bao giờ cho đọc lại. Thiếu một trong 4 cái dưới đây thì đăng nhập báo lỗi 503.

**6.1. Mở Git Bash ở thư mục repo và dán lại 3 lối tắt.** Lối tắt ở bước 0 mất khi đóng cửa sổ
Git Bash, nên dán lại cho chắc. Dán trong Git Bash bằng **Shift+Insert** hoặc chuột phải → Paste
(Ctrl+V thường không chạy).

```bash
cd /c/duong-dan/toi/hara    # thay bằng thư mục repo của bạn
wr() { pnpm --filter @hara/api exec wrangler "$@"; }
putsec() { read -rsp "$1: " v; echo; printf '%s' "$v" | wr secret put "$1" --env production; }
newkey() { node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"; }
```

Ba dòng cuối không in ra gì, như vậy là đúng.

**6.2. `APP_ORIGIN`: địa chỉ web của bạn.** API dùng nó để biết request đến từ đúng trang Hara
và để tạo link đăng nhập. Giá trị là địa chỉ in ra ở bước 5, ví dụ
`https://hara-web.abc.workers.dev`, **không** có dấu `/` ở cuối.

```bash
putsec APP_ORIGIN
```

Máy hiện `APP_ORIGIN:` và chờ. Dán địa chỉ rồi bấm Enter. Chữ bạn dán **không hiện ra**, đó là
cố ý. Kết quả mong đợi: một dòng có `Success! Uploaded secret APP_ORIGIN`.

**6.3. Ba khóa mã hóa ngẫu nhiên.** Mỗi khóa là 32 byte ngẫu nhiên, máy tự tạo:

- `EMAIL_HASH_KEY`: biến email thành mã để tìm tài khoản mà không lưu email dạng chữ.
- `PII_KEY`: mã hóa email trong cơ sở dữ liệu.
- `HEALTH_KEK`: khóa bọc các khóa riêng của từng người cho dữ liệu sức khỏe.

Mỗi dòng dưới đây tạo một khóa, in nó ra để bạn lưu, rồi gửi lên Cloudflare. Chạy từng dòng:

```bash
k=$(newkey); echo "EMAIL_HASH_KEY=$k"; printf '%s' "$k" | wr secret put EMAIL_HASH_KEY --env production
k=$(newkey); echo "PII_KEY=$k"; printf '%s' "$k" | wr secret put PII_KEY --env production
k=$(newkey); echo "HEALTH_KEK=$k"; printf '%s' "$k" | wr secret put HEALTH_KEK --env production
```

Mỗi dòng in ra kiểu `PII_KEY=Xy3...` (43 ký tự sau dấu `=`) rồi `Success! Uploaded secret ...`.
**Chép 3 dòng `TÊN=giá trị` vào trình quản lý mật khẩu** (Bitwarden, 1Password...) rồi xóa màn
hình bằng lệnh `clear`. Mất `PII_KEY` hoặc `HEALTH_KEK` là không đọc lại được dữ liệu đã mã hóa.
Đừng chạy lại các dòng này sau khi đã có người dùng thật: khóa mới sẽ thay khóa cũ.

**6.4. Kiểm tra.**

```bash
wr secret list --env production
```

Phải thấy đủ 4 tên: `APP_ORIGIN`, `EMAIL_HASH_KEY`, `PII_KEY`, `HEALTH_KEK`. Cloudflare tự đưa
API lên phiên bản mới mỗi lần nhập bí mật, không cần deploy lại.

## 7. Chọn cách đăng nhập (cần làm ít nhất một)

Bước 6 chuẩn bị nơi lưu tài khoản. Bước này cho Hara một cách xác minh bạn là ai.
**Google là cách nhanh nhất** vì không cần thêm dịch vụ nào khác.

### Cách A — Google (khuyên dùng để thử)

1. Mở https://console.cloud.google.com, đăng nhập Gmail, tạo project mới tên `Hara`.
2. Vào **APIs & Services → OAuth consent screen** (có nơi gọi là **Google Auth Platform**):
   - App name: `Hara`, User support email: Gmail của bạn.
   - Audience: **External**.
   - Ở **Test users**, thêm chính Gmail bạn sẽ dùng để đăng nhập. Khi app còn ở chế độ Testing,
     chỉ những email này đăng nhập được.
3. Vào **Credentials** (hoặc **Clients**) → **Create credentials → OAuth client ID**:
   - Application type: **Web application**, Name: `Hara web`.
   - Authorized redirect URIs → Add URI: địa chỉ web của bạn nối thêm
     `/api/v1/auth/callback/google`, ví dụ
     `https://hara-web.abc.workers.dev/api/v1/auth/callback/google`. Phải khớp từng ký tự.
   - Bấm Create. Google hiện **Client ID** (đuôi `.apps.googleusercontent.com`) và
     **Client secret** (bắt đầu bằng `GOCSPX-`).
4. Gửi hai giá trị đó lên Cloudflare, mỗi lệnh dán một giá trị rồi Enter:

```bash
putsec GOOGLE_CLIENT_ID
putsec GOOGLE_CLIENT_SECRET
```

### Cách B — Link qua email (cần Turnstile và Resend)

Turnstile là ô chống bot của Cloudflare, Resend là dịch vụ gửi email. Cả hai có gói miễn phí.

1. **Turnstile:** Cloudflare dashboard → **Turnstile → Add widget**. Widget name `Hara`, Hostname
   là phần tên miền của web (ví dụ `hara-web.abc.workers.dev`, không có `https://`), Mode
   **Managed**. Bấm Create, ghi lại **Site key** và **Secret key**.
2. **Resend:** đăng ký ở https://resend.com → **API Keys → Create API key** → chép khóa (bắt đầu
   bằng `re_`). Chưa có tên miền riêng thì người gửi là `Hara <onboarding@resend.dev>`; khi đó
   Resend chỉ gửi tới chính email bạn dùng đăng ký Resend, đủ để bạn tự thử.
3. Gửi bí mật, rồi build lại web kèm Site key (thay `<site-key>` bằng Site key thật):

```bash
putsec TURNSTILE_SECRET     # dán Secret key của Turnstile
putsec RESEND_API_KEY       # dán khóa re_...
putsec EMAIL_FROM           # dán: Hara <onboarding@resend.dev>
PUBLIC_TURNSTILE_SITE_KEY=<site-key> pnpm deploy:web
```

Từ nay mỗi lần deploy web phải có `PUBLIC_TURNSTILE_SITE_KEY=...` ở đầu lệnh, nếu không ô xác
minh biến mất và đăng nhập bằng email báo lỗi.

### Chạy thử trên máy khi chưa có Google hay Resend

Thử toàn bộ luồng đăng nhập trên máy, link in ra terminal thay vì gửi email:

```bash
pnpm db:migrate:local
cat > apps/api/.dev.vars <<EOT
APP_ORIGIN=http://localhost:8787
EMAIL_HASH_KEY=$(newkey)
PII_KEY=$(newkey)
HEALTH_KEK=$(newkey)
EOT
pnpm dev:stack
```

Mở `http://localhost:8787/dang-nhap`, nhập email, rồi mở link trong dòng
`[local only] sign-in link:` ở terminal. Dừng bằng Ctrl+C. `.dev.vars` đã nằm trong `.gitignore`,
không commit nó. Bản trên Cloudflare không bao giờ in link ra log.

## 8. Thử đăng nhập

1. Mở `<địa chỉ web>/dang-nhap`, tích hai ô (đủ 16 tuổi, đồng ý điều khoản).
2. Bấm đăng nhập bằng Google (cách A) hoặc nhập email rồi mở link trong hộp thư (cách B).
3. Sau khi đăng nhập, trang chuyển tới `/app` và báo 404. Trang này chưa được làm, như vậy là bình thường.
4. Mở `<địa chỉ web>/api/v1/me`. Thấy thông tin tài khoản dạng JSON là đã đăng nhập; báo 401 là chưa.

## Khi có lỗi

```bash
cd apps/api && pnpm exec wrangler tail --env production   # xem log API trực tiếp, Ctrl+C để dừng
```

- Lỗi 503 `not_configured`: thiếu một bí mật ở bước 6 hoặc 7. Chạy `wr secret list --env production`.
- Google báo `redirect_uri_mismatch`: địa chỉ ở bước 7A.3 không khớp `APP_ORIGIN`.
- Google báo app chưa được xác minh hoặc chặn truy cập: thêm Gmail của bạn vào Test users.
- `wr` hoặc `putsec` báo `command not found`: dán lại bước 6.1.
- Lệnh treo ở câu hỏi y/n trong Git Bash: chạy lại lệnh đó trong PowerShell
  (`pnpm --filter @hara/api exec wrangler ...`).
- Deploy web báo không tìm thấy service `hara-api`: chạy `pnpm deploy:api` trước.
- Console trình duyệt báo font bị Content Security Policy chặn: Hara chưa tải font nào, lỗi này
  do tiện ích trình duyệt chèn vào. Mở cửa sổ ẩn danh để kiểm tra.
