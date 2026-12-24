# Kết quả kiểm thử sau triển khai

> **Trạng thái:** Đã hoàn tất **T1–T7 = `PASS`** trên cụm AWS EC2 (`ap-south-1`, Kubernetes `v1.30.14`, namespace `todo-app`), kèm kết quả **Load test** thật.
> Tuyệt đối không đưa access key, mật khẩu, token JWT hoặc connection string đầy đủ vào file này hay ảnh chụp minh chứng.

- **URL công khai:** `http://13.232.185.4:30080` (`worker1`) và `http://13.203.157.83:30080` (`worker2`, IP cấp mới sau Stop/Start; IP cũ `13.203.78.19`) — cả 2 đều đã phản hồi `HTTP/1.1 200 OK` tại `/health` (`Server: nginx/1.27.5`, `{"status":"ok","database":"connected"}`, xác nhận lúc `24/12/2026 01:56 +07:00`).
- **Nền tảng / Region:** AWS EC2 — `ap-south-1` (Mumbai), cụm Kubernetes `v1.30.14` (3 node: `cp`, `worker1`, `worker2`, Flannel CNI)
- **Phiên bản (Git tag / Image tag):** `v1.0` (`tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0`, `postgres:17-alpine`)
- **Ngày kiểm thử:** `24/12/2026` (T1/T2/T3/T5 `200`/T6 & Load test: `01:36–01:37 +07:00`; T4/T5 `503`/T7/Failover/CloudWatch trên `cp`: `05:30–05:56 UTC` / `12:30–12:56 +07:00`)
- **Người thực hiện:** Bảo Minh (kiểm thử API/UI & load test từ xa bằng `smoke test` + `scripts/load-test.sh`) & Đình Hiếu (T4, T7, CloudWatch, failover trên `cp`)

## 1. Bảng kiểm thử T1–T7 (theo đề bài cuối kỳ)

| Mã | Tình huống | Kết quả mong đợi | Trạng thái | Ghi chú / Ảnh minh chứng |
| :--- | :--- | :--- | :---: | :--- |
| T1 | Mở URL công khai | Trang web hiển thị bình thường | PASS | `GET http://13.232.185.4:30080/` → `200 HTML`, giao diện cuối kỳ sạch (không còn telemetry giả giữa kỳ). Ảnh: [`docs/evidence/t1-live-web.png`](evidence/t1-live-web.png) & [`docs/evidence/t1-t3-live-web-dashboard.jpg`](evidence/t1-t3-live-web-dashboard.jpg) *(nên chụp bổ sung kèm thanh URL trình duyệt nếu chèn vào báo cáo PDF)*. |
| T2 | Đăng ký và đăng nhập | Người dùng truy cập được chức năng cá nhân; user khác không xem/sửa/xóa được dữ liệu của nhau | PASS | Sai mật khẩu → `401`; đăng nhập `demo1@example.test` → `200` + JWT; `/api/auth/me` khớp; đăng ký trùng `DEMO1@EXAMPLE.TEST` → `409`; `demo2@example.test` đăng nhập được (`total=2`) và gọi `GET/PUT/DELETE` vào task của `demo1` → đều trả `404`. *(Không lưu mật khẩu trong Git.)* |
| T3 | Thêm, sửa, xóa công việc | Đổi tên, mô tả, thời hạn, trạng thái; lọc `Chưa hoàn thành` / `Đã hoàn thành`; dữ liệu thay đổi đúng trong DB | PASS | `demo1@example.test` có sẵn `total=8` (`pending=4`, `completed=4`, tổng bộ lọc khớp `total`); `POST` → `201`, `PUT` đổi đủ trường → `200`, `PATCH` toggle `completed` → `200`, `DELETE` → `200`, `GET` lại → `404` (đã dọn task tạm). |
| T4 | Khởi động lại ứng dụng | Dữ liệu vẫn còn sau khi restart/tạo lại container gắn lại named volume | PASS | Trên AWS `cp` (`172.31.6.186`): kiểm tra trước restart `users=2, tasks=10` → chạy `kubectl rollout restart deployment/db -n todo-app` → `deployment "db" successfully rolled out` → kiểm tra lại vẫn **`users=2, tasks=10`**. Ảnh: [`docs/evidence/t4-k8s-persistence.jpg`](evidence/t4-k8s-persistence.jpg). |
| T5 | Gọi `/health` | Trả HTTP `200` khi DB kết nối tốt (và `503` khi ngắt DB) | PASS | `200`: `GET http://13.232.185.4:30080/health` → `HTTP/1.1 200 OK`, `{"status":"ok","database":"connected"}` (không lộ thông tin nội bộ DB). `503`: ghi nhận thật qua Kubernetes events trong lúc restart `deployment/db` (`Warning Unhealthy: Readiness probe failed: HTTP probe failed with statuscode: 503` trên cả 2 pod `backend`). |
| T6 | Gửi dữ liệu không hợp lệ | Title rỗng/toàn dấu cách, sai kiểu, ID không tồn tại, thiếu token → trả lỗi `400`/`401`/`404`, app không dừng | PASS | Thiếu token gọi `/api/tasks` → `401`; title chỉ khoảng trắng, ngày sai (`2026-02-30`), ID không phải số, `completed=maybe`, JSON lỗi → đều `400`; sau đó `/health` vẫn trả `200`. |
| T7 | Xem log trên cloud | Tìm được request bình thường và lỗi thử nghiệm trong log cloud; không lộ mật khẩu/token | PASS | Trên AWS `cp`: chạy `kubectl logs -n todo-app -l app=backend --tail=100` (`2026-12-24T05:31:15Z–05:32:15Z`) thấy rõ cả request thường (`GET /health`, `level:"info"`, `status:200`, `durationMs: 0–2`) và lỗi thử nghiệm (`POST /api/auth/login` payload `{"email":"bad"}`, `level:"warn"`, `status:400`, `durationMs: 1`); không lộ mật khẩu, JWT hay chuỗi kết nối DB. Ảnh: [`docs/evidence/t7-k8s-backend-logs.jpg`](evidence/t7-k8s-backend-logs.jpg). |

*Tổng hợp smoke test tự động trên `http://13.232.185.4:30080`: `19/19` assertion `PASS`.*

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

- **Lệnh đã chạy:** `scripts/load-test.sh http://13.232.185.4:30080/health 100 10` (`2026-12-24T01:37:45+07:00`)
- **Thông lượng (req/s), độ trễ min/avg/max, tỷ lệ lỗi HTTP:**
  - Thời gian hoàn tất: `5.16 s`
  - HTTP `2xx` (`HTTP 200`): `100 / 100 (100.00%)`
  - Lỗi / Non-2xx: `0`
  - Thông lượng: `19.39 req/s`
  - Độ trễ (ms): `min=273.49`, `avg=299.67`, `max=376.71`
- **Đối chiếu với CPU/RAM/DB connections trên CloudWatch:** Đã có ảnh CloudWatch Metrics của `worker1` (`i-037bb4dbfa27e9fbc`, khung `04:45–05:45 UTC` ngày `24/12/2026`, ảnh [`docs/evidence/cloudwatch-worker1.jpg`](evidence/cloudwatch-worker1.jpg)): `CPUUtilization` ổn định mức thấp (~`2.5%`), `NetworkIn` tăng vọt tới ~`331.84K` lúc `05:40 UTC` cùng `NetworkOut`. *(Lưu ý: khung giờ ảnh này không trùng thời điểm chạy `load-test.sh` lúc `01:37 +07:00` / `18:37 UTC` ngày `23/12/2026`; nếu cần đối chiếu sát từng giây thì chạy lại cùng lúc khi quay/chụp.)*

## 4. Kịch bản chịu lỗi (`worker2` `NotReady`)

- **Lệnh đã chạy trên `cp`:** `./scripts/cloud/03-collect-failover-evidence.sh` (`2026-12-24 05:56:50 UTC`, ảnh [`docs/evidence/failover-worker2-notready.jpg`](evidence/failover-worker2-notready.jpg)).
- **Kết quả ghi nhận thực tế từ terminal:**
  - `cp` (`172.31.6.186`) và `worker1` (`172.31.9.151`): **`Ready`**; `worker2` (`172.31.11.176`): **`NotReady`**.
  - Các event `Warning NodeNotReady` xuất hiện trên `pod/backend-cfbff44f9-bq9n9` và `pod/frontend-8664bf965d-zwskx` (`2m9s` trước thời điểm chụp). Tại mốc này, pod trên `worker2` chưa bị evict vì thời gian chờ mặc định của Kubernetes là ~5 phút.
  - `db-7d95f5b9bd-9mjbc` vẫn `1/1 Running` trên `worker1` (`26m`), cùng `backend-cfbff44f9-gdghg` và `frontend-8664bf965d-bk92z`. *(Ghi nhớ giới hạn: DB dùng `hostPath` gắn cố định trên `worker1` nên không tự failover nếu `worker1` ngừng hoạt động.)*
  - File log gốc trên `cp`: `docs/cloud-hieu/failover-log-aws-20261224_055650.txt` *(chờ Đình Hiếu push từ `cp` lên Git).*
