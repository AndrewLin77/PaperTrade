output "instance_id" {
  value = aws_instance.api.id
}

output "instance_arn" {
  value = aws_instance.api.arn
}

output "public_dns" {
  description = "CloudFront's origin for /api/*."
  value       = aws_eip.api.public_dns
}

output "security_group_id" {
  value = aws_security_group.api.id
}

output "repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "repository_arn" {
  value = aws_ecr_repository.api.arn
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.api.name
}
