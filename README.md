# Ứng dụng Quản lý Công việc Cá nhân trên Cloud

> **Học phần:** Điện toán đám mây (Cloud Computing) — Project cuối kỳ  
> **Lưu trữ bài giữa kỳ:** Toàn bộ mã nguồn, manifest K8s và tài liệu giữa kỳ được giữ nguyên tại Git tag `archive/midterm-cka`.

---

## 1. Mô tả project & Thành viên nhóm

Ứng dụng web quản lý công việc cá nhân gồm các chức năng: đăng ký, đăng nhập, thêm công việc (tên, mô tả, thời hạn), xem danh sách theo từng người dùng, cập nhật (tên, mô tả, thời hạn, trạng thái), xóa công việc, lọc theo trạng thái **`Chưa hoàn thành`** và **`Đã hoàn thành`**, lưu dữ liệu bền vững trong PostgreSQL 17 và cung cấp endpoint kiểm tra trạng thái **`/health`**.

| Thành viên | Vai trò chính | Tỷ lệ đóng góp |
| :--- | :--- | :---: |
| Bảo Minh | Phát triển ứng dụng (Backend + Frontend), Docker, CI/CD, khung Terraform/scripts | 33,3% |
| Đình Hiếu | Hạ tầng Cloud, bảo mật (MFA/IAM/SG/secret), CloudWatch, dự toán chi phí & dọn tài nguyên | 33,3% |
| Duy Anh | Database thực nghiệm, kiểm thử T1–T7 & load test, sơ đồ, tài liệu & tổng hợp nộp bài | 33,3% |

*(Ghi chú: Cần xác nhận với giảng viên về quy mô nhóm 3 thành viên so với mức 5 sinh viên ghi trong đề.)*

---

## 2. Sơ đồ kiến trúc

> Ảnh sơ đồ chính thức sẽ được Duy Anh xuất tại `docs/architecture.png` khớp đúng hệ thống đang chạy.

```mermaid
flowchart LR
  User["Trình duyệt người dùng"] -->|"HTTP :80 (tùy chọn HTTPS :443)"| FE["frontend (Nginx 1.27 Alpine)<br/>Static React + reverse proxy /api/, /health"]
  FE -->|"Mạng Docker nội bộ :5000"| BE["backend (Node.js 20 / Express)<br/>JWT + bcryptjs + pg Pool (app_user)"]
  BE -->|"Mạng Docker nội bộ :5432"| DB[("db (PostgreSQL 17 Alpine)<br/>Named volume: pgdata")]
  FE -. "awslogs (7 ngày)" .-> CW["AWS CloudWatch Logs & Metrics"]
  BE -. "awslogs (7 ngày)" .-> CW
  DB -. "awslogs (7 ngày)" .-> CW
```

*Lưu ý về phạm vi DB:* PostgreSQL chạy trong container Docker trên cùng máy ảo EC2 với named volume `pgdata` (tự quản lý backup/cập nhật, **không** phải dịch vụ Managed RDS).

---

## 3. Công nghệ & Dịch vụ Cloud

- **Frontend:** React 18, Vite 6, TailwindCSS 3, Nginx 1.27 Alpine (multi-stage build, reverse proxy `/api/` và `/health`).
- **Backend:** Node.js 20 Alpine, Express 4, `pg`, `bcryptjs`, `jsonwebtoken`.
- **Database:** PostgreSQL 17 Alpine (`users`–`tasks`, role ít quyền `app_user`, index `(user_id, completed)` và `(user_id, due_date)`).
- **Container & Registry:** Docker, Docker Compose, Docker Hub (`tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0` — không dùng `latest`).
- **Cloud (dự kiến tối ưu 0 đ):** AWS Free Tier / Student credit tại region **`ap-southeast-1` (Singapore)** — 1 EC2 (`t3.micro`, 20 GB `gp3`, 1 Public IPv4), Security Group khóa chặt (`80` công khai, tùy chọn `443`, `22` chỉ IP admin, khóa kín `5000` & `5432`), IAM Role tối thiểu cho CloudWatch Logs (retention 7 ngày) & Metrics (EC2 CPU/Network có sẵn miễn phí; RAM/disk nếu cần xem trên CloudWatch thì cài thêm CloudWatch Agent), AWS Budgets Alert.
- **IaC & CI/CD:** Terraform (`terraform/`), GitHub Actions (`.github/workflows/ci-cd.yml`).

---

## 4. Cách chạy trên máy cá nhân

1. Sao chép file cấu hình mẫu và tự điền giá trị bí mật trên máy mình (không commit `.env`):
   ```bash
   cp .env.example .env
   ```
   Đảm bảo `DB_PASSWORD` trùng với `APP_DB_PASSWORD`, và đặt `JWT_SECRET` ngẫu nhiên tối thiểu 16–32 ký tự (`openssl rand -hex 32`).
2. Khởi chạy toàn bộ 3 dịch vụ bằng Docker Compose:
   ```bash
   docker compose up --build -d
   ```
3. Kiểm tra trạng thái container và endpoint `/health`:
   ```bash
   docker compose ps
   curl http://localhost/health
   ```
4. Nạp tài khoản demo và dữ liệu mẫu (không hardcode mật khẩu trong Git):
   ```bash
   docker compose exec -e DEMO_USER_PASSWORD='<mat_khau_demo>' backend node seed.js
   ```
   Hai tài khoản demo giả được tạo: `demo1@example.test` (8 công việc: 4 `Chưa hoàn thành`, 4 `Đã hoàn thành`) và `demo2@example.test` (2 công việc để kiểm tra cách ly dữ liệu).
5. Truy cập `http://localhost` trên trình duyệt.

*Lưu ý khi phát triển cục bộ không qua Docker Compose:* chạy `npm ci` trong `backend/` và `frontend/`, trỏ `.env` tới PostgreSQL 17 đã chạy `database/init/01-schema.sql` và `database/init/02-app-user.sh`, rồi chạy `npm start` (cổng `5000`) và `npm run dev` (cổng `3000`, đã proxy `/api` và `/health`).

---

## 5. Cách build & đẩy Docker image

```bash
# Build cục bộ (Linux/macOS/Git Bash)
./scripts/build-and-push.sh tonton15 v1.0

# Build và đẩy lên Docker Hub (sau khi chạy `docker login`)
./scripts/build-and-push.sh tonton15 v1.0 --push
```

Trên Windows PowerShell:
```powershell
.\scripts\build-and-push.ps1 -DockerUser tonton15 -ImageTag v1.0
.\scripts\build-and-push.ps1 -DockerUser tonton15 -ImageTag v1.0 -Push
```

*(Script tự từ chối tag `latest`.)*

---

## 6. Các bước triển khai lên AWS EC2 (dùng Terraform)

1. Bật **MFA** trên tài khoản AWS root, tạo **IAM user** có quyền cần thiết (không dùng root hằng ngày) và tạo **EC2 Key Pair** trên AWS Console (lưu file `.pem` ngoài Git).
2. Điền biến Terraform:
   ```bash
   cd terraform
   cp terraform.tfvars.example terraform.tfvars
   # Sửa key_name, admin_ssh_cidr (<IP_CUA_BAN>/32), alert_emails
   terraform init
   terraform plan
   terraform apply
   ```
3. SSH vào máy ảo EC2 bằng lệnh in ra từ `terraform output ssh_command`.
4. Clone repository, tạo file `.env` thật trên server (từ `.env.example`, điền `AWS_REGION`, `AWS_CLOUDWATCH_LOG_GROUP` đúng với Terraform output).
5. Khởi chạy bằng Docker Hub images và gửi log sang CloudWatch:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.cloud.yml pull
   docker compose -f docker-compose.yml -f docker-compose.cloud.yml up -d
   docker compose -f docker-compose.yml -f docker-compose.cloud.yml logs -f --tail=50
   ```
6. Nạp dữ liệu demo (bước 4 mục 4) và kiểm tra URL công khai từ `terraform output app_url` và `health_url`.

*(Nếu nhóm bật HTTPS miễn phí với DuckDNS + Let's Encrypt: đặt `enable_https = true` trong `terraform.tfvars` để mở cổng `443`.)*

---

## 7. Các biến môi trường cần cấu hình

Xem đầy đủ tên biến và giá trị mẫu tại [`.env.example`](.env.example). Các nhóm chính:
- **PostgreSQL init:** `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `APP_DB_USER`, `APP_DB_PASSWORD`.
- **Backend:** `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_POOL_MAX`, `DB_SSL`, `DB_SSL_CA_PATH`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`.
- **Frontend / Compose:** `APP_PORT`, `DOCKER_IMAGE_PREFIX`, `IMAGE_TAG`.
- **Seed demo:** `DEMO_USER_PASSWORD`.
- **CloudWatch Logs (trên EC2):** `AWS_REGION`, `AWS_CLOUDWATCH_LOG_GROUP`.

---

## 8. Cách kiểm thử và xem log

- **Kiểm tra trạng thái `/health`:**
  ```bash
  curl -i http://<PUBLIC_IP>/health
  ```
- **Xem log container cục bộ / trên EC2:**
  ```bash
  docker compose logs -f backend
  docker compose logs -f frontend
  docker compose logs -f db
  ```
  Trên AWS Console: mở **CloudWatch → Log groups → `/todo-app/production`** (streams: `backend`, `frontend`, `db`).
- **Kiểm chứng Database (ràng buộc `UNIQUE`, `CHECK`, `ROLLBACK`, `EXPLAIN`, `pg_stat_activity`):** xem [`database/verify-db.sql`](database/verify-db.sql).
- **Sao lưu và kiểm chứng khôi phục (`pg_dump -Fc` / `pg_restore`):**
  ```bash
  ./scripts/backup-restore-db.sh backup
  ./scripts/backup-restore-db.sh verify-restore backups/<ten_file>.dump
  ```
- **Kiểm thử tải đồng thời:**
  ```bash
  ./scripts/load-test.sh http://<PUBLIC_IP>/health 200 10
  ```
- **Ghi nhận kết quả T1–T7:** cập nhật vào [`docs/test-results.md`](docs/test-results.md) (đã che toàn bộ thông tin bí mật).

---

## 9. Cách xóa toàn bộ tài nguyên cloud sau khi chấm

1. Sao lưu đầy đủ ảnh minh chứng, log cần thiết và file backup cần giữ (ngoài Git).
2. Xóa toàn bộ tài nguyên do Terraform quản lý:
   ```bash
   cd terraform
   terraform destroy
   ```
3. Kiểm tra thủ công trên AWS Console tại region `ap-southeast-1`:
   - **EC2:** không còn instance đang chạy, không còn Elastic IP thừa, không còn EBS volume/snapshot thừa.
   - **CloudWatch:** kiểm tra log group `/todo-app/production` đã xóa hoặc hết hạn.
   - **Billing:** xác nhận không còn chi phí phát sinh tiếp.
