output "address" {
  description = "Private DNS name of the database."
  value       = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "security_group_id" {
  value = aws_security_group.db.id
}

output "database_url_parameter_arn" {
  value = aws_ssm_parameter.database_url.arn
}

output "instance_id" {
  value = aws_db_instance.this.identifier
}

output "connection" {
  description = "For clients that build their own URL with another CA path (the price loader Lambda)."
  sensitive   = true
  value = {
    username = var.username
    password = random_password.db.result
    address  = aws_db_instance.this.address
    port     = aws_db_instance.this.port
    database = var.database_name
  }
}
