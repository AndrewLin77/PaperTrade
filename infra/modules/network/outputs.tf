output "vpc_id" {
  value = aws_vpc.this.id
}

output "public_subnet_ids" {
  value = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  value = aws_subnet.private[*].id
}

output "private_route_table_id" {
  value = aws_route_table.private.id
}

output "s3_prefix_list_id" {
  description = "S3's address ranges in this region, for security group rules to the gateway endpoint."
  value       = aws_vpc_endpoint.s3.prefix_list_id
}
