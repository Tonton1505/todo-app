output "instance_id" {
  description = "ID máy ảo EC2"
  value       = aws_instance.app_server.id
}

output "public_ip" {
  description = "Địa chỉ IP công khai duy nhất của EC2"
  value       = aws_instance.app_server.public_ip
}

output "app_url" {
  description = "URL công khai truy cập ứng dụng"
  value       = "http://${aws_instance.app_server.public_ip}"
}

output "health_url" {
  description = "URL kiểm tra trạng thái /health"
  value       = "http://${aws_instance.app_server.public_ip}/health"
}

output "cloudwatch_log_group" {
  description = "Tên CloudWatch Log Group lưu log container (retention 7 ngày)"
  value       = aws_cloudwatch_log_group.app.name
}

output "ssh_command" {
  description = "Lệnh SSH mẫu vào máy ảo EC2"
  value       = "ssh -i /path/to/${var.key_name}.pem ubuntu@${aws_instance.app_server.public_ip}"
}
