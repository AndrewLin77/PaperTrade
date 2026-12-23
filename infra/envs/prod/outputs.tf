output "site_url" {
  value = module.edge.site_url
}

output "deploy_role_arn" {
  description = "Set as the repository variable AWS_DEPLOY_ROLE_ARN."
  value       = module.github_deploy.role_arn
}

output "github_setup_command" {
  description = "Creates the repository variable the deploy workflow needs (not a secret)."
  value       = "gh variable set AWS_DEPLOY_ROLE_ARN --body ${module.github_deploy.role_arn}"
}

output "api_instance_id" {
  description = "For SSM Session Manager: aws ssm start-session --target <id>"
  value       = module.app.instance_id
}

output "database_address" {
  description = "Private; reach it through an SSM port forward (see infra/README.md)."
  value       = module.database.address
}

output "ecr_repository_url" {
  value = module.app.repository_url
}
