output "state_bucket" {
  description = "Put this in infra/envs/prod/backend.hcl."
  value       = aws_s3_bucket.state.id
}

output "backend_hcl" {
  description = "Contents for infra/envs/prod/backend.hcl."
  value       = <<-EOT
    bucket       = "${aws_s3_bucket.state.id}"
    key          = "prod/terraform.tfstate"
    region       = "${var.region}"
    use_lockfile = true
    encrypt      = true
  EOT
}

output "github_oidc_provider_arn" {
  value = aws_iam_openid_connect_provider.github.arn
}
