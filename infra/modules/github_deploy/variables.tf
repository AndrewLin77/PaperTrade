variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "github_repository" {
  description = "owner/name"
  type        = string
}

variable "github_subject_prefix" {
  description = <<-EOT
    Start of the OIDC token's sub claim, before ":environment:...". GitHub issues immutable subjects
    ("repo:<owner>@<owner id>/<name>@<repo id>") when the repository has them on, which this one does
    (GET repos/<owner>/<name>/actions/oidc/customization/sub); null means the classic "repo:<owner>/<name>".
  EOT
  type        = string
  default     = null
}

variable "github_environment" {
  description = "GitHub environment the deploy job runs in."
  type        = string
  default     = "production"
}

variable "repository_arn" {
  description = "ECR repository for the API image."
  type        = string
}

variable "instance_arn" {
  type = string
}

variable "web_bucket_arn" {
  type = string
}

variable "distribution_id" {
  type = string
}

variable "image_tag_parameter_arn" {
  type = string
}

variable "deploy_config_parameter_arn" {
  type = string
}

variable "lambda_function_arns" {
  description = "Functions whose code the deploy uploads (modules/jobs)."
  type        = list(string)
}
