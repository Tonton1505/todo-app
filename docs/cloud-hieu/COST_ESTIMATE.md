# Bảng Ước tính Chi phí Vận hành 1 Tháng (AWS EC2 — `ap-south-1`)

* **Ngày tra cứu giá:** `23/12/2026` *(lấy trực tiếp từ bảng giá AWS EC2 On-Demand hiển thị trên màn hình Launch Instance tại tài khoản của nhóm, region `ap-south-1` — Mumbai; kiểm chứng lại trên [AWS Pricing Calculator](https://calculator.aws/) trước khi chốt PDF).*
* **Công thức chuẩn đề bài:**
  `Tổng chi phí = Compute (theo giờ) + Storage (EBS gp3) + Backup ngoài gói + Replica/HA + I/O & Data Transfer Out + Public IPv4`
* **Giả định vận hành:**
  * Chạy full tháng: **`730 giờ/tháng`** (24/7).
  * Chế độ đồ án (tối ưu bằng cách `Stop` 3 EC2 khi không test/demo): ước tính **`~40 giờ/tháng`**.
  * Lưu trữ EBS `gp3`: `cp` (`20 GiB`) + `worker1` (`15 GiB`) + `worker2` (`15 GiB`) = **`50 GiB gp3`**.
  * `Data Transfer Out`: `1–5 GB/tháng` (nằm trong mức miễn phí `100 GB/tháng` của AWS).
  * Không dùng ALB, NAT Gateway, Elastic IP thừa hay RDS.

---

## Bảng so sánh chi phí hàng tháng

| Hạng mục | Thông số thực tế | Đơn giá tham khảo (USD) | Trong Free Tier / Credit *(chạy demo ~40 giờ/tháng)* | Giá chuẩn On-Demand *(bật 24/7 = 730 giờ/tháng)* |
| :--- | :--- | :--- | :---: | :---: |
| **Compute — `cp`** | 1× `c7i-flex.large` (`2 vCPU, 4 GiB`) | `$0.08479 / giờ` | **$0.00** *(trừ Free Tier credit)* | `$61.90` |
| **Compute — `worker1` + `worker2`** | 2× `t3.small` (`2 vCPU, 2 GiB`) | `$0.02240 / giờ × 2` | **$0.00** *(trừ Free Tier credit)* | `$32.70` |
| **Storage (EBS `gp3`)** | `50 GiB` (`20 + 15 + 15`) | `~$0.091 / GiB-tháng` *(tham khảo `ap-south-1`)* | **$0.00** *(trong gói Free Tier/credit)* | `~$4.55` |
| **Public IPv4 (3 IP)** | 3× Public IPv4 gắn trực tiếp EC2 khi chạy | `$0.005 / giờ / IP` | **$0.00** *(trong credit / tắt máy không giữ IP)* | `~$10.95` |
| **Backup ngoài gói** | `pg_dump` lưu file local (không dùng EBS Snapshot tự động) | `$0.00` | **$0.00** | `$0.00` |
| **I/O & Data Transfer Out** | `1–5 GB/tháng` | Miễn phí `100 GB/tháng` đầu | **$0.00** | `$0.00` |
| **CloudWatch Metrics cơ bản** | `CPUUtilization`, `NetworkIn/Out` | Miễn phí mặc định 5 phút/lần | **$0.00** | `$0.00` |
| **TỔNG ƯỚC TÍNH / THÁNG** | | | **$0.00** *(chi tiêu thực tế)* | **`~$110.10 / tháng`** |

> **Lưu ý minh bạch cho Báo cáo & Vấn đáp:**
> * **AWS Budget Alert (`$5/tháng`, cảnh báo `20%/60%/100%`) chỉ gửi email cảnh báo, KHÔNG tự động tắt EC2.**
> * So với phương án chạy `1 × t3.small` + Docker Compose (~`$20/tháng` On-Demand), mô hình **3 EC2 + Kubernetes** tốn compute gấp ~5 lần nếu bật 24/7 — nhưng vì chỉ bật khi kiểm thử/demo/chấm rồi `Stop` ngay, tổng chi phí thực tế trong đồ án vẫn được kiểm soát ở mức **`$0.00`** trong credit AWS Free Tier.
> * Khi chấm xong, nhóm sẽ `Terminate` cả 3 EC2 và kiểm tra xóa sạch EBS để đảm bảo hóa đơn sau đồ án bằng **`$0.00`**.
