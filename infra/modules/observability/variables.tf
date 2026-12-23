variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "alert_email" {
  description = "Where alarms and budget warnings go."
  type        = string
}

variable "api_log_group_name" {
  type = string
}

variable "instance_id" {
  type = string
}

variable "db_instance_id" {
  type = string
}

variable "metric_namespace" {
  type    = string
  default = "PaperTrade"
}

variable "monthly_budget_usd" {
  type    = number
  default = 1
}
