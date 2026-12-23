# Ứng dụng Quản lý Công việc Cá nhân trên Cloud

> **Học phần:** Điện toán đám mây (Cloud Computing) — Project cuối kỳ  
> **Lưu trữ bài giữa kỳ:** Toàn bộ mã nguồn và tài liệu giữa kỳ cũ được giữ nguyên tại Git tag `archive/midterm-cka`.

---

## 1. Mô tả project & Thành viên nhóm

Ứng dụng web quản lý công việc cá nhân đáp ứng đầy đủ các chức năng tối thiểu của đề bài: tạo tài khoản & đăng nhập, thêm công việc mới (tên, mô tả, thời hạn), xem danh sách theo từng người dùng, cập nhật (tên, mô tả, thời hạn, trạng thái), xóa công việc, lọc theo trạng thái **`Chưa hoàn thành`** và **`Đã hoàn thành`**, lưu dữ liệu bền vững trong PostgreSQL 17 và cung cấp endpoint kiểm tra trạng thái **`/health`**.

| Thành viên | Vai trò chính | Tỷ lệ đóng góp |
| :--- | :--- | :---: |
| Bảo Minh | Ứng dụng (Backend + Frontend), Docker, CI/CD, Database verification local & đồng bộ repo/sơ đồ | 33,3% |
| Đình Hiếu | Hạ tầng AWS EC2 3 node (`ap-south-1`), Kubernetes `v1.30.14` + Flannel, bảo mật (MFA/IAM/SG/Secret), CloudWatch & dự toán chi phí | 33,3% |
| Duy Anh | Kiểm thử T1–T7 trên URL công khai, Load test, video demo & tổng hợp hồ sơ nộp | 33,3% |

*(Ghi chú: Nhóm cần xác nhận với giảng viên về quy mô 3 thành viên so với mức 5 sinh viên ghi trong đề.)*

---

## 2. Sơ đồ kiến trúc & Luồng dữ liệu

### 2.1. Kiến trúc tổng thể (3 AWS EC2 — Kubernetes `v1.30.14`)
![Sơ đồ kiến trúc hệ thống](docs/architecture.png)

### 2.2. Sơ đồ thực thể quan hệ (`users` – `tasks`)
![Sơ đồ ER users và tasks](docs/er-diagram.png)

### 2.3. Luồng xử lý request (trình duyệt → database)
![Sơ đồ luồng xử lý request](docs/request-flow.png)

---

## 3. Công nghệ & Dịch vụ Cloud đã sử dụng

- **Frontend:** React 18, Vite 6, TailwindCSS 3, phục vụ bởi `nginx:1.27-alpine` (multi-stage build, reverse proxy `/api/` và `/health`).
- **Backend:** Node.js `20-alpine`, Express 4, `pg`, `bcryptjs`, `jsonwebtoken` (chạy `USER node`, log JSON không lộ secret, kiểm tra kết nối DB thật tại `/health`).
- **Database:** PostgreSQL `17-alpine` (`tododb`, bảng `users`–`tasks`, role ít quyền `app_user`, 2 index `(user_id, completed)` và `(user_id, due_date)`).
- **Container & Registry:** Docker, Docker Hub (`tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0` — không dùng `latest`), Docker Compose (cho môi trường phát triển/kiểm thử local).
- **CI/CD:** GitHub Actions (`.github/workflows/ci-cd.yml`) — kiểm tra secret trong Git, build BE/FE, `bash -n` toàn bộ script và tự build/push image gắn tag bất biến (`sha-<7_ky_tu>` / `v*`).
- **Cloud (AWS Free Tier / Credit, Region `ap-south-1` — Mumbai):**
  - **Compute:** 3 máy ảo EC2 Ubuntu 26.04.1 LTS chạy cụm **Kubernetes `v1.30.14`** (`kubeadm` + `containerd` + **Flannel CNI**, namespace `todo-app`):
    - `cp` (`c7i-flex.large`, 2 vCPU, 4 GiB RAM, 20 GiB `gp3`) — Control Plane.
    - `worker1` (`t3.small`, 2 vCPU, 2 GiB RAM, 15 GiB `gp3`) — chạy `frontend`, `backend`, `db`.
    - `worker2` (`t3.small`, 2 vCPU, 2 GiB RAM, 15 GiB `gp3`) — chạy `frontend`, `backend` (phục vụ kiểm thử chịu lỗi khi tắt `worker2`).
  - **Lưu trữ bền vững DB:** `PersistentVolume` / `PersistentVolumeClaim` (`2Gi`, `hostPath` `/var/lib/todo-app/pgdata` gắn cố định trên `worker1`). *Lưu ý giới hạn: DB không tự failover nếu `worker1` ngừng hoạt động.*
  - **Observability:** AWS CloudWatch Metrics (`CPUUtilization`, `NetworkIn`, `NetworkOut`) và `kubectl logs -n todo-app`.
  - **Chi phí & Bảo mật:** AWS Budgets Alert (`$5/tháng`, cảnh báo `20%/60%/100%`), MFA tài khoản root, IAM user quyền thấp, Security Group `k8s-cluster-sg` (chi tiết tại [`docs/cloud-hieu/CLOUD_INFRA_REPORT.md`](docs/cloud-hieu/CLOUD_INFRA_REPORT.md) và [`docs/cloud-hieu/COST_ESTIMATE.md`](docs/cloud-hieu/COST_ESTIMATE.md)).

---

## 4. Cách chạy trên máy cá nhân (Local — Docker Compose)

1. Sao chép file cấu hình mẫu và tự điền giá trị bí mật trên máy mình (**không** commit `.env`):
   ```bash
   cp .env.example .env
   ```
   Đảm bảo `DB_PASSWORD` trùng với `APP_DB_PASSWORD`, và đặt `JWT_SECRET` ngẫu nhiên tối thiểu 16–32 ký tự (`openssl rand -hex 32`).
2. Khởi chạy toàn bộ 3 dịch vụ:
   ```bash
   docker compose up --build -d
   ```
3. Kiểm tra trạng thái container và `/health`:
   ```bash
   docker compose ps
   curl http://localhost/health
   ```
4. Nạp tài khoản demo và dữ liệu mẫu (email giả đuôi `.test`, không hardcode mật khẩu trong Git):
   ```bash
   docker compose exec -e DEMO_USER_PASSWORD='<mat_khau_demo>' backend node seed.js
   ```
   - `demo1@example.test`: 8 công việc (4 `Chưa hoàn thành`, 4 `Đã hoàn thành`).
   - `demo2@example.test`: 2 công việc (kiểm chứng cách ly dữ liệu giữa 2 user).
5. Truy cập `http://localhost` trên trình duyệt.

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

*(Script tự động từ chối tag `latest`.)*

---

## 6. Các bước triển khai lên Cloud (3 AWS EC2 + Kubernetes)

Xem hướng dẫn chi tiết tại [`k8s/README.md`](k8s/README.md) và [`docs/cloud-hieu/CLOUD_INFRA_REPORT.md`](docs/cloud-hieu/CLOUD_INFRA_REPORT.md). Tóm tắt:

1. **Chuẩn bị 3 máy ảo AWS EC2 (`ap-south-1`):** `cp`, `worker1`, `worker2`, cấu hình Security Group `k8s-cluster-sg` (chỉ mở `30080` công khai, `22` chỉ IP quản trị `/32`, `6443` giới hạn nội bộ VPC/SG + IP admin, nội bộ SG cho Flannel; **khóa kín `5000` và `5432`**).
2. **Cài Kubernetes prerequisites trên cả 3 node:**
   ```bash
   sudo bash scripts/cloud/01-setup-k8s-node.sh
   ```
3. **Khởi tạo Control Plane (`cp`), cài Flannel & join `worker1`, `worker2`:**
   ```bash
   sudo kubeadm init --apiserver-advertise-address=<CP_PRIVATE_IP> --pod-network-cidr=10.244.0.0/16 --node-name=cp
   kubectl apply -f https://github.com/flannel-io/flannel/releases/latest/download/kube-flannel.yml
   # Chạy lệnh kubeadm join in ra trên worker1 và worker2
   kubectl get nodes -o wide   # Đảm bảo 3/3 Ready
   ```
4. **Tạo Secret thật trên `cp` (KHÔNG commit file này) & triển khai ứng dụng:**
   ```bash
   cp k8s/02-secret.example.yaml k8s/02-secret.yaml
   nano k8s/02-secret.yaml
   ./scripts/cloud/02-deploy-k8s-app.sh
   ```
5. **Nạp dữ liệu mẫu & kiểm tra URL công khai:**
   ```bash
   kubectl exec -n todo-app deploy/backend -- env DEMO_USER_PASSWORD='<mat_khau_demo_moi>' node seed.js
   curl http://<PUBLIC_IP_WORKER1>:30080/health
   ```

*(Lưu ý: nếu `Stop/Start` EC2 không gắn Elastic IP, Public IP sẽ thay đổi sau mỗi lần bật lại máy.)*

---

## 7. Các biến môi trường cần cấu hình

- **Local (Docker Compose):** xem đầy đủ tên biến và giá trị mẫu tại [`.env.example`](.env.example).
- **Cloud (Kubernetes):**
  - Biến thường: [`k8s/01-configmap.yaml`](k8s/01-configmap.yaml) (`POSTGRES_DB`, `POSTGRES_USER`, `APP_DB_USER`, `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_POOL_MAX`, `DB_SSL`, `DB_SSL_CA_PATH`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `AWS_REGION`).
  - Biến bí mật: [`k8s/02-secret.example.yaml`](k8s/02-secret.example.yaml) (`POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `DB_PASSWORD`, `JWT_SECRET`) — sao chép thành `k8s/02-secret.yaml` trên `cp` (đã chặn trong `.gitignore`).
- **Seed dữ liệu mẫu:** `DEMO_USER_PASSWORD`.
- **CI/CD (GitHub Actions Secrets):** `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`.

---

## 8. Cách kiểm thử và xem log

- **Kiểm tra trạng thái `/health`:**
  ```bash
  curl -i http://<PUBLIC_IP_WORKER1>:30080/health
  ```
- **Xem log ứng dụng trên Kubernetes (không lộ mật khẩu/token):**
  ```bash
  kubectl logs -n todo-app -l app=backend --tail=100
  kubectl logs -n todo-app -l app=frontend --tail=100
  kubectl logs -n todo-app -l app=db --tail=100
  ```
  Trên AWS Console: mở **CloudWatch → Metrics → EC2** để theo dõi `CPUUtilization`, `NetworkIn`, `NetworkOut`.
- **Kiểm chứng Database (`UNIQUE`, `CHECK`, `ROLLBACK`, `EXPLAIN`, `app_user`, `pg_stat_activity`):** xem [`database/verify-db.sql`](database/verify-db.sql) và log kết quả local đã thu thập tại [`docs/db-verification-evidence.md`](docs/db-verification-evidence.md).
- **Sao lưu & kiểm chứng khôi phục (`pg_dump -Fc` / `pg_restore`):**
  ```bash
  # Trên máy local (Docker Compose)
  ./scripts/backup-restore-db.sh backup
  ./scripts/backup-restore-db.sh verify-restore backups/<ten_file>.dump

  # Trên cụm Kubernetes cloud (chạy từ cp)
  ./scripts/backup-restore-db.sh k8s-backup
  ./scripts/backup-restore-db.sh k8s-verify-restore backups/<ten_file>.dump
  ```
- **Kiểm thử tải đồng thời:**
  ```bash
  ./scripts/load-test.sh http://<PUBLIC_IP_WORKER1>:30080/health 200 10
  ```
- **Thu thập log chịu lỗi K8s (khi `Stop` `worker2`):**
  ```bash
  ./scripts/cloud/03-collect-failover-evidence.sh todo-app
  ```
- **Bảng kết quả T1–T7:** cập nhật tại [`docs/test-results.md`](docs/test-results.md) (đã che toàn bộ secret).

---

## 9. Cách xóa toàn bộ tài nguyên Cloud sau khi chấm

1. Sao lưu đầy đủ ảnh minh chứng, log và file backup cần giữ (ngoài Git).
2. Xóa tài nguyên Kubernetes trên `cp`:
   ```bash
   kubectl delete namespace todo-app
   kubectl delete pv todo-pgdata-pv
   ```
3. Trên **AWS Console (`ap-south-1` — Mumbai)**:
   - **EC2 → Instances:** chọn cả 3 máy (`cp`, `worker1`, `worker2`) → **`Terminate instances`**.
   - **EC2 → Volumes / Snapshots / Elastic IPs:** xác nhận không còn tài nguyên thừa tính phí.
   - **Billing:** chụp ảnh xác nhận chi phí dừng phát sinh.
