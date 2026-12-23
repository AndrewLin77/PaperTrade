variable "project" {
  type    = string
  default = "papertrade"
}

variable "environment" {
  type    = string
  default = "prod"
}

variable "region" {
  description = "Region for everything (CloudFront and Budgets are global)."
  type        = string
  default     = "us-east-1"
}

variable "github_repository" {
  description = "owner/name of the repository whose production environment may deploy."
  type        = string
  default     = "AndrewLin77/PaperTrade"
}

variable "alert_email" {
  description = "Receives alarms and budget warnings. Keep it in terraform.tfvars (gitignored)."
  type        = string
}

variable "instance_type" {
  type    = string
  default = "t3.micro"
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_deletion_protection" {
  description = "Set to false and apply before terraform destroy."
  type        = bool
  default     = true
}

variable "monthly_budget_usd" {
  type    = number
  default = 1
}

variable "log_level" {
  type    = string
  default = "info"
}
