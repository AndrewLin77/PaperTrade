variable "name" {
  description = "Name prefix, e.g. papertrade-prod."
  type        = string
}

variable "region" {
  type = string
}

variable "cidr_block" {
  type    = string
  default = "10.20.0.0/16"
}
