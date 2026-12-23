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
