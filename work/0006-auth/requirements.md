# 0006 — Sign-in (email magic link + Google), sessions, consent

risk: **high**
Tóm tắt: Người dùng đăng nhập bằng link gửi qua email hoặc tài khoản Google, không có mật
khẩu. Khi đăng ký phải trả lời đủ 16 tuổi và đồng ý điều khoản; đồng ý xử lý dữ liệu sức
khỏe được hỏi riêng. Phiên đăng nhập lưu trong cookie an toàn. Chưa gửi email thật: dùng
biến môi trường và placeholder cho tới khi bạn mở tài khoản gửi email.

## Acceptance criteria
- AC1: Given a new email, When the person requests a link and opens it within 15 minutes in the same browser, Then an account is created and a session cookie is set.
- AC2: Given a used or expired link, When opened, Then sign-in fails with a generic message and no session.
- AC3: Given Google sign-in, When the callback returns with a valid state/PKCE, Then the person is signed in; a mismatched state is refused.
- AC4: Given sign-up, When the age answer is under 16, Then no account or email is stored.
- AC5: Given sign-up, Then terms consent is required and recorded (purpose, version, time); health-data consent is a separate, optional step.
- AC6: Given 5 link requests for one email within 15 minutes, Then further requests are refused (429) without revealing whether the email exists.
- AC7: Sign-out revokes the session server-side; "sign out everywhere" revokes all sessions.
- AC8: Every sign-in, sign-out and consent change writes an audit event without the raw email.

## Out of scope
Payments, trial clock, health-data storage, admin area, mobile bearer tokens (contract only).

## Data touched
| Data | Store | Sensitive? | New |
|---|---|---|---|
| users (email encrypted + keyed hash for lookup) | D1 core | personal | yes |
| sessions, verification tokens (hashed) | D1 core | secret | yes |
| consents | D1 core | personal | yes |
| audit_events | D1 audit | personal (hashed ids) | yes |

## Open questions for the owner
- Email sender: Resend was approved as the default. The account and domain DNS are yours to set up; until then links are written to the local log in development only.
