# Kết quả kiểm thử sau triển khai

> **Trạng thái:** Mẫu chưa điền — chỉ ghi nhận **kết quả thật** sau khi triển khai trên URL công khai.
> Tuyệt đối không đưa access key, mật khẩu, token JWT hoặc connection string đầy đủ vào file này hay ảnh chụp minh chứng.

- **URL công khai:** `http://13.232.185.4:30080` *(hoặc `http://13.203.78.19:30080` — lưu ý kiểm tra lại IP sau khi bật EC2 vì không dùng Elastic IP; lần kiểm tra `24/12/2026 01:13` cả 2 URL chưa phản hồi)*
- **Nền tảng / Region:** AWS EC2 — `ap-south-1` (Mumbai), cụm Kubernetes `v1.30.14` (3 node: `cp`, `worker1`, `worker2`, Flannel CNI)
- **Phiên bản (Git tag / Image tag):** `v1.0` (`tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0`, `postgres:17-alpine`)
- **Ngày kiểm thử:** *(điền)*
- **Người thực hiện:** *(điền)*

## 1. Bảng kiểm thử T1–T7 (theo đề bài cuối kỳ)

| Mã | Tình huống | Kết quả mong đợi | Trạng thái | Ghi chú / Ảnh minh chứng |
| :--- | :--- | :--- | :---: | :--- |
| T1 | Mở URL công khai | Trang web hiển thị bình thường | Chưa chạy | |
| T2 | Đăng ký và đăng nhập | Người dùng truy cập được chức năng cá nhân; user khác không xem/sửa/xóa được dữ liệu của nhau | Chưa chạy | |
| T3 | Thêm, sửa, xóa công việc | Đổi tên, mô tả, thời hạn, trạng thái; lọc `Chưa hoàn thành` / `Đã hoàn thành`; dữ liệu thay đổi đúng trong DB | Chưa chạy | |
| T4 | Khởi động lại ứng dụng | Dữ liệu vẫn còn sau khi restart/tạo lại container gắn lại named volume | Chưa chạy | |
| T5 | Gọi `/health` | Trả HTTP `200` khi DB kết nối tốt (và `503` khi ngắt DB) | Chưa chạy | |
| T6 | Gửi dữ liệu không hợp lệ | Title rỗng/toàn dấu cách, sai kiểu, ID không tồn tại, thiếu token → trả lỗi `400`/`401`/`404`, app không dừng | Chưa chạy | |
| T7 | Xem log trên cloud | Tìm được request bình thường và lỗi thử nghiệm trong log cloud; không lộ mật khẩu/token | Chưa chạy | |

## 2. Kiểm chứng Database (theo tài liệu *Cloud Database*)

> Chi tiết log thực tế (đã che secret, **môi trường LOCAL Docker Desktop — PostgreSQL `17.12`**) xem tại [`docs/db-verification-evidence.md`](db-verification-evidence.md). Khi triển khai xong trên AWS EC2 cần ghi rõ thêm trạng thái cloud thật.

- **Schema `users–tasks` & dữ liệu mẫu (không dữ liệu cá nhân thật):** PASS (local — `demo1@example.test`: 8 task, `demo2@example.test`: 2 task)
- **Role `app_user` ít quyền (không phải superuser):** PASS (local — `rolsuper=f`, `rolcreatedb=f`, `rolcreaterole=f`, `can_create_in_public=f`)
- **Thử ràng buộc `UNIQUE` (trùng email) & `CHECK` (`title=' '`):** PASS (local — lỗi `23505` và `23514` khi ghi trực tiếp bằng `app_user`)
- **Thử transaction `BEGIN / UPDATE / ROLLBACK`:** PASS (local — `completed`: `t → f → t`)
- **Index & `EXPLAIN` truy vấn lọc theo user và trạng thái:** PASS (local — dùng `users_email_key` và `idx_tasks_user_completed`)
- **Dữ liệu trước/sau khi dừng, xóa container và tạo lại gắn cùng named volume:** PASS (local — khớp MD5 checksum `users`: 2 dòng, `tasks`: 10 dòng)
- **Sao lưu & khôi phục (`pg_dump -Fc` / `pg_restore` sang DB mới, đối chiếu dòng + md5 + thời gian):** PASS (local — `7.6K`, restore `495 ms`, khớp MD5 cả `users` và `tasks`)
  - *Giới hạn:* chỉ kiểm chứng trong cùng cụm PostgreSQL (`pg_dump` chỉ sao lưu 1 DB, chưa gồm role/cấu hình toàn cụm; chưa kiểm chứng mất toàn máy, PITR, backup từ xa, tự động failover).
- **Thử kết nối sai secret:** PASS (local qua mạng `app_net` — `scram-sha-256` trả lỗi `28P01`, log `leaked: false`; *lưu ý loopback `127.0.0.1` bên trong container `db` mặc định dùng `trust` của image `postgres:17-alpine`*)
- **Kiểm tra `pg_stat_activity` & 6 tín hiệu giám sát DB:** PASS (local — `max_connections = 100`, `1 active / 1 idle`, `tododb = 7806 kB`; pool backend `1 × 10 = 10`)

## 3. Kiểm thử tải (điểm cộng, nếu thực hiện)

- Lệnh đã chạy: *(điền)*
- Thông lượng (req/s), độ trễ min/avg/max, tỷ lệ lỗi HTTP: *(điền)*
- Đối chiếu với CPU/RAM/DB connections trên CloudWatch: *(điền)*
