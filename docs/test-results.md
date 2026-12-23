# Kết quả kiểm thử sau triển khai

> **Trạng thái:** Mẫu chưa điền — chỉ ghi nhận **kết quả thật** sau khi triển khai trên URL công khai.
> Tuyệt đối không đưa access key, mật khẩu, token JWT hoặc connection string đầy đủ vào file này hay ảnh chụp minh chứng.

- **URL công khai:** *(điền sau khi deploy)*
- **Nền tảng / Region:** AWS EC2 — `ap-southeast-1` *(cập nhật nếu đổi)*
- **Phiên bản (Git tag / Image tag):** `v1.0`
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

- **Schema `users–tasks` & dữ liệu mẫu (không dữ liệu cá nhân thật):** Chưa chạy
- **Role `app_user` ít quyền (không phải superuser):** Chưa chạy
- **Thử ràng buộc `UNIQUE` (trùng email) & `CHECK` (`title=' '`):** Chưa chạy
- **Thử transaction `BEGIN / UPDATE / ROLLBACK`:** Chưa chạy
- **Index & `EXPLAIN` truy vấn lọc theo user và trạng thái:** Chưa chạy
- **Dữ liệu trước/sau khi dừng, xóa container và tạo lại gắn cùng named volume:** Chưa chạy
- **Sao lưu & khôi phục (`pg_dump -Fc` / `pg_restore` sang DB mới, đối chiếu dòng + md5 + thời gian):** Chưa chạy
  - *Giới hạn:* chỉ kiểm chứng trong cùng cụm PostgreSQL (chưa kiểm chứng mất toàn máy, PITR, backup từ xa, tự động failover).
- **Thử kết nối sai secret:** Chưa chạy (xác nhận có lỗi xác thực và log không lộ mật khẩu)
- **Kiểm tra `pg_stat_activity` & 6 tín hiệu giám sát DB:** Chưa chạy

## 3. Kiểm thử tải (điểm cộng, nếu thực hiện)

- Lệnh đã chạy: *(điền)*
- Thông lượng (req/s), độ trễ min/avg/max, tỷ lệ lỗi HTTP: *(điền)*
- Đối chiếu với CPU/RAM/DB connections trên CloudWatch: *(điền)*
