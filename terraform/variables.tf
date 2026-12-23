variable "project_name" {
  description = "Tên định danh dự án cho tài nguyên AWS"
  type        = string
  default     = "todo-app"
}

variable "aws_region" {
  description = "Region triển khai gần người dùng Việt Nam (Singapore)"
  type        = string
  default     = "ap-southeast-1"
}

variable "instance_type" {
  description = "Loại máy ảo EC2 Free Tier (ví dụ t3.micro hoặc t2.micro tùy tài khoản)"
  type        = string
  default     = "t3.micro"
}

variable "volume_size_gb" {
  description = "Dung lượng ổ đĩa gp3 (GB)"
  type        = number
  default     = 20
}

variable "key_name" {
  description = "Tên EC2 Key Pair đã tạo sẵn trên AWS Console (KHÔNG đưa file .pem lên Git)"
  type        = string
}

variable "admin_ssh_cidr" {
  description = "Dải IP được phép SSH cổng 22 (ví dụ x.x.x.x/32, KHÔNG dùng 0.0.0.0/0)"
  type        = string

  validation {
    condition     = var.admin_ssh_cidr != "0.0.0.0/0"
    error_message = "admin_ssh_cidr must be restricted to your IP (/32), not 0.0.0.0/0."
  }
}

variable "enable_https" {
  description = "Mở cổng 443 nếu nhóm cấu hình DuckDNS + Let's Encrypt HTTPS"
  type        = bool
  default     = false
}

variable "monthly_budget_usd" {
  description = "Ngưỡng ngân sách cảnh báo hàng tháng (USD)"
  type        = number
  default     = 5
}

variable "alert_emails" {
  description = "Danh sách email nhận cảnh báo ngân sách (để rỗng nếu chưa cấu hình)"
  type        = list(string)
  default     = []
}
