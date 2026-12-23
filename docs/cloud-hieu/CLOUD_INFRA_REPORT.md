# Báo cáo Phần Hạ tầng Cloud, Bảo mật, Giám sát & Chi phí (Đình Hiếu — 33,3%)

> **Ghi chú đồng bộ kiến trúc (đã thống nhất cả 3 thành viên):**
> Thay vì chỉ chạy 1 EC2 + Docker Compose (`ap-southeast-1`), nhóm triển khai **3 máy ảo AWS EC2 chạy Kubernetes thật (`cp`, `worker1`, `worker2`) tại Region `ap-south-1` (Mumbai)** để đạt độ sẵn sàng cao (High Availability), phân tải Pod trên 2 worker và kiểm chứng kịch bản chịu lỗi khi tắt node. Toàn bộ container image giữ nguyên bản build từ CI/CD của Bảo Minh: `tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0`, và `postgres:17-alpine`.

---

## 1. Dịch vụ Cloud & Lý do chọn Region
* **Nền tảng:** Amazon Web Services (AWS EC2, VPC/Security Group, IAM, AWS Budgets, CloudWatch Metrics).
* **Region:** `ap-south-1` (Mumbai, AZ `ap-south-1b`).
* **Lý do chọn:** Tài khoản AWS Free Tier hỗ trợ sẵn cả `c7i-flex.large` (`2 vCPU, 4 GiB RAM`) và `t3.small` (`2 vCPU, 2 GiB RAM`) ở nhãn *Free tier eligible*, đủ tài nguyên chạy cụm Kubernetes 3 node ổn định với chi phí tối ưu.

### Thông số 3 máy ảo AWS EC2 thực tế
| Node | Vai trò | Instance Type | OS / Kernel | Runtime | Private IP | Public IP |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`cp`** | `control-plane` | `c7i-flex.large` | Ubuntu 26.04.1 LTS / `7.0.0-1021-aws` | `containerd://2.2.2` | `172.31.6.186` | `65.0.106.149` |
| **`worker1`** | Worker Node 1 | `t3.small` | Ubuntu 26.04.1 LTS / `7.0.0-1021-aws` | `containerd://2.2.2` | `172.31.9.151` | `13.232.185.4` |
| **`worker2`** | Worker Node 2 | `t3.small` | Ubuntu 26.04.1 LTS / `7.0.0-1021-aws` | `containerd://2.2.2` | `172.31.11.176` | `13.203.157.83` |

---

## 2. Dựng cụm Kubernetes & Triển khai ứng dụng
1. **Chuẩn bị hệ thống trên cả 3 node (`scripts/cloud/01-setup-k8s-node.sh`):**
   * Tắt swap, nạp kernel modules `overlay` và `br_netfilter`, cấu hình `sysctl` (`ip_forward=1`, `bridge-nf-call-iptables=1`).
   * Cài đặt `containerd` (bật `SystemdCgroup = true`) và bộ `kubelet`, `kubeadm`, `kubectl` (`v1.30.14`, giữ phiên bản bằng `apt-mark hold`).
2. **Khởi tạo Control Plane (`cp`) & CNI Flannel:**
   * `kubeadm init --apiserver-advertise-address=172.31.6.186 --pod-network-cidr=10.244.0.0/16 --node-name=cp`.
   * Cài CNI plugin **Flannel** (`kube-flannel.yml`).
   * Cho `worker1` và `worker2` gia nhập cụm bằng `kubeadm join` → **`kubectl get nodes -o wide` hiển thị `3/3 Ready`**.
3. **Triển khai ứng dụng (`k8s/` + `scripts/cloud/02-deploy-k8s-app.sh`):**
   * Namespace riêng: `todo-app`.
   * **PostgreSQL (`postgres:17-alpine`)**: lưu bền vững bằng `PersistentVolume` + `PersistentVolumeClaim` (`pgdata-pvc`, `2Gi`), khởi tạo schema & least-privilege role `app_user` tự động qua `ConfigMap`.
   * **Backend (`tonton15/todo-backend:v1.0`)**: `replicas: 2`, `podAntiAffinity` chia đều 2 worker, `readinessProbe`/`livenessProbe` trỏ `/health`, `Service` nội bộ `ClusterIP` cổng `5000`.
   * **Frontend (`tonton15/todo-frontend:v1.0`)**: `replicas: 2`, `podAntiAffinity`, override `ConfigMap` Nginx DNS resolver sang CoreDNS Kubernetes (`10.96.0.10`), `Service` `NodePort` cổng **`30080`**.

* **URL công khai kiểm thử:**
  * Web UI: `http://13.232.185.4:30080` (hoặc `http://13.203.157.83:30080`)
  * Healthcheck: `http://13.232.185.4:30080/health`

---

## 3. Quản lý Cấu hình, Secret, MFA, IAM & Firewall
* **Cấu hình & Secret:** Biến thường đặt trong `ConfigMap` (`k8s/01-configmap.yaml`); mật khẩu DB (`POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `DB_PASSWORD`) và `JWT_SECRET` đặt trong `Secret` (`k8s/02-secret.yaml`, đã chặn trong `.gitignore`, trên Git chỉ có `02-secret.example.yaml`).
* **Bảo mật tài khoản Cloud:**
  * Bật **MFA** (xác thực đa yếu tố) trên tài khoản AWS root. *(Đính kèm ảnh `evidence/05-iam-mfa-budget.png` đã che thông tin nhạy cảm.)*
  * Tạo **IAM user riêng** (quyền vừa đủ cho thao tác EC2 hằng ngày, không dùng root).
* **Security Group (`k8s-cluster-sg` — `sg-0228865812c4df79f`):**
  * `SSH` (`22`): giới hạn IP quản trị *(khuyến nghị `/32` khi chấm)*.
  * `Custom TCP` (`6443`): Kubernetes API Server.
  * `Custom TCP` (`30080`): truy cập Web Frontend qua NodePort.
  * `All traffic` nội bộ từ chính `sg-0228865812c4df79f`: giao tiếp Flannel & cụm K8s.
  * **Khóa kín cổng `5000` (Backend) và `5432` (PostgreSQL)** khỏi Internet.
* **AWS Budget Alert:** thiết lập mức `$5/tháng`, cảnh báo `20% / 60% / 100%` (`$1 / $3 / $5`) gửi email cả 3 thành viên. *(Lưu ý: Budget alert chỉ gửi cảnh báo, **không tự tắt** tài nguyên.)*

---

## 4. Giám sát (Logs & Metrics) và Kịch bản Chịu lỗi
* **Application Logs (T7):** xem log trực tiếp không lộ mật khẩu/token bằng `kubectl logs -n todo-app -l app=backend --tail=100` (ghi nhận cả request thường HTTP 200 và request lỗi thử nghiệm HTTP 400).
* **CloudWatch Metrics:** theo dõi miễn phí `CPUUtilization`, `NetworkIn`, `NetworkOut` của 3 EC2 trong **CloudWatch → Metrics → EC2**; chụp lại biểu đồ trước/trong khi Duy Anh chạy `scripts/load-test.sh`.
* **Kịch bản chịu lỗi (Fault Tolerance):** dừng `worker2` trên AWS Console → `kubectl get nodes -w` ghi nhận `worker2` chuyển `NotReady` → Pod `backend`/`frontend` trên `worker2` được Kubernetes tự động lập lịch lại sang `worker1` → ứng dụng vẫn phục vụ bình thường qua `http://13.232.185.4:30080`. Log chi tiết lưu tại `docs/cloud-hieu/failover-log-aws-*.txt`.

---

## 5. Khó khăn gặp phải & Cách xử lý
1. **Lỗi `Invalid BASE64 encoding of user data` trên AWS Console:** do script `01-setup-prerequisites.sh` có ký tự tiếng Việt/emoji. **Cách xử lý:** viết lại bản ASCII sạch `scripts/cloud/01-setup-k8s-node.sh` và chạy qua `scp`/`ssh`.
2. **Xung đột sửa rule Security Group (`already exists`):** khi sửa đè trực tiếp rule cũ trên Console AWS bị trùng `22`/`6443`. **Cách xử lý:** xóa sạch rule cũ, lưu, rồi thêm mới đúng 4 rule tối thiểu.
3. **Nginx trả về `502 Bad Gateway` khi đưa từ Docker Compose sang K8s:** file `frontend/nginx.conf` dùng Docker DNS `127.0.0.11`. **Cách xử lý:** mount `ConfigMap` override `default.conf` dùng CoreDNS Kubernetes (`10.96.0.10`) trỏ `http://backend.todo-app.svc.cluster.local:5000` mà không cần rebuild image của Bảo Minh.
4. **Public IP của `worker2` tự đổi sau khi Stop/Start kiểm thử chịu lỗi:** từ `13.203.78.19` đổi sang `13.203.157.83` làm endpoint cũ bị timeout. **Cách xử lý:** cập nhật IP mới trong báo cáo/tài liệu bàn giao; trong môi trường production nên gắn Elastic IP hoặc đặt Load Balancer/Domain phía trước.

---

## 6. Phương án dọn tài nguyên sau khi chấm điểm
1. Sao lưu đầy đủ ảnh minh chứng cùng Duy Anh trước khi xóa.
2. Xóa namespace & PV trên cụm: `kubectl delete namespace todo-app && kubectl delete pv todo-pgdata-pv`.
3. Trên AWS Console (`ap-south-1`), chọn cả 3 EC2 (`cp`, `worker1`, `worker2`) → `Terminate instances`, kiểm tra sạch **EBS Volumes**, **Snapshots**, **Elastic IPs** và chụp ảnh xác nhận không còn tài nguyên tính phí.
