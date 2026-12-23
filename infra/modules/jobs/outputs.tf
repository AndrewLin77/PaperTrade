output "fetch_function_name" {
  value = aws_lambda_function.fetch.function_name
}

output "load_function_name" {
  value = aws_lambda_function.load.function_name
}

output "function_arns" {
  value = [aws_lambda_function.fetch.arn, aws_lambda_function.load.arn]
}

output "security_group_id" {
  description = "The loader's security group, which the database admits."
  value       = aws_security_group.load.id
}
