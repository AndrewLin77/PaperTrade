variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  description = "Private subnets for the loader, which must reach the database."
  type        = list(string)
}

variable "s3_prefix_list_id" {
  description = "S3's prefix list, for the loader's route to the gateway endpoint."
  type        = string
}

variable "raw_bucket" {
  description = "The price archive (modules/storage)."
  type        = object({ id = string, arn = string })
}

variable "database" {
  description = "Connection details (modules/database output connection)."
  type = object({
    username = string
    password = string
    address  = string
    port     = number
    database = string
  })
  sensitive = true
}

variable "database_security_group_id" {
  type = string
}

variable "massive_api_key_parameter" {
  description = "SSM SecureString holding the Massive API key."
  type        = string
}

variable "alerts_topic_arn" {
  type = string
}

variable "schedule" {
  description = "When fetch-prices runs, in New York time. Massive's free plan publishes a day's prices after the close."
  type        = string
  default     = "cron(30 18 ? * MON-FRI *)"
}

variable "runtime" {
  type    = string
  default = "nodejs24.x"
}

variable "log_retention_days" {
  type    = number
  default = 14
}
