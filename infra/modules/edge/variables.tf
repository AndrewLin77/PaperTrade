variable "name" {
  type = string
}

variable "web_bucket" {
  type = object({ id = string, arn = string, regional_domain = string })
}

variable "media_bucket" {
  type = object({ id = string, arn = string, regional_domain = string })
}

variable "api_origin_domain" {
  description = "Public DNS name of the API host."
  type        = string
}

variable "upload_origin" {
  description = "Origin the browser PUTs uploads to, e.g. https://<bucket>.s3.us-east-1.amazonaws.com."
  type        = string
}

variable "extra_origins" {
  description = "More site origins allowed to upload (a custom domain)."
  type        = list(string)
  default     = []
}

variable "price_class" {
  description = "PriceClass_100: North America and Europe edges only, the cheapest."
  type        = string
  default     = "PriceClass_100"
}
