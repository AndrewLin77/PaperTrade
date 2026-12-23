variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  description = "Private subnets in at least two availability zones."
  type        = list(string)
}

variable "client_security_group_ids" {
  description = "Security groups allowed to connect, by a label for the rule description."
  type        = map(string)
}

variable "engine_version" {
  description = "PostgreSQL major version; RDS picks the current minor version."
  type        = string
  default     = "18"
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "database_name" {
  type    = string
  default = "papertrade"
}

variable "username" {
  type    = string
  default = "papertrade"
}

variable "deletion_protection" {
  description = "Refuse to delete the database. Turn off (and apply) before terraform destroy."
  type        = bool
  default     = true
}

variable "final_snapshot" {
  description = "Keep a snapshot when the database is deleted (snapshot storage is billed after the free tier)."
  type        = bool
  default     = false
}

variable "parameter_prefix" {
  description = "SSM path prefix, e.g. /papertrade/prod."
  type        = string
}

variable "ca_bundle_path" {
  description = "Where the RDS CA bundle is mounted in the API container."
  type        = string
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "backup_retention_days" {
  description = "Daily automated backups to keep. Free-plan accounts allow at most 1."
  type        = number
  default     = 1
}
