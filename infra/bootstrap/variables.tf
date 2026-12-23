variable "project" {
  description = "Name prefix for every resource."
  type        = string
  default     = "papertrade"
}

variable "region" {
  description = "AWS region for the state bucket (use the same region as the main stack)."
  type        = string
  default     = "us-east-1"
}
