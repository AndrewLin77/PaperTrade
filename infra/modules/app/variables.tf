variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "vpc_cidr" {
  type = string
}

variable "subnet_id" {
  description = "A public subnet."
  type        = string
}

variable "instance_type" {
  description = "x86_64 type (the image is built for amd64), e.g. t3.micro."
  type        = string
  default     = "t3.micro"
}

variable "parameter_prefix" {
  type = string
}

variable "media_bucket_arn" {
  type = string
}

variable "ca_bundle_path" {
  type = string
}

variable "log_retention_days" {
  type    = number
  default = 14
}
