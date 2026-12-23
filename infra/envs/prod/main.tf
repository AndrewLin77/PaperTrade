# PaperTrade production: CloudFront in front of an S3-hosted client and one EC2 API host, with RDS
# PostgreSQL, an S3 media bucket, and two Lambdas that import each day's closing prices. Designed to stay inside the AWS free tier: no NAT gateway, no load
# balancer, no Secrets Manager, no interface endpoints. See infra/README.md.

data "aws_caller_identity" "current" {}

locals {
  name             = "${var.project}-${var.environment}"
  parameter_prefix = "/${var.project}/${var.environment}"
  vpc_cidr         = "10.20.0.0/16"
  # Where the API container finds the RDS certificate bundle (downloaded by the host at boot).
  ca_bundle_path = "/etc/papertrade/rds-ca.pem"
}

module "network" {
  source     = "../../modules/network"
  name       = local.name
  region     = var.region
  cidr_block = local.vpc_cidr
}

module "storage" {
  source     = "../../modules/storage"
  name       = local.name
  account_id = data.aws_caller_identity.current.account_id
}

module "app" {
  source           = "../../modules/app"
  name             = local.name
  region           = var.region
  vpc_id           = module.network.vpc_id
  vpc_cidr         = local.vpc_cidr
  subnet_id        = module.network.public_subnet_ids[0]
  instance_type    = var.instance_type
  parameter_prefix = local.parameter_prefix
  media_bucket_arn = module.storage.media_bucket.arn
  ca_bundle_path   = local.ca_bundle_path
}

module "database" {
  source                    = "../../modules/database"
  name                      = local.name
  vpc_id                    = module.network.vpc_id
  subnet_ids                = module.network.private_subnet_ids
  client_security_group_ids = { api = module.app.security_group_id, load-prices = module.jobs.security_group_id }
  instance_class            = var.db_instance_class
  deletion_protection       = var.db_deletion_protection
  parameter_prefix          = local.parameter_prefix
  ca_bundle_path            = local.ca_bundle_path
}

module "edge" {
  source            = "../../modules/edge"
  name              = local.name
  web_bucket        = module.storage.web_bucket
  media_bucket      = module.storage.media_bucket
  api_origin_domain = module.app.public_dns
  upload_origin     = "https://${module.storage.media_bucket.id}.s3.${var.region}.amazonaws.com"
}

module "jobs" {
  source                     = "../../modules/jobs"
  name                       = local.name
  region                     = var.region
  vpc_id                     = module.network.vpc_id
  subnet_ids                 = module.network.private_subnet_ids
  s3_prefix_list_id          = module.network.s3_prefix_list_id
  raw_bucket                 = module.storage.raw_bucket
  database                   = module.database.connection
  database_security_group_id = module.database.security_group_id
  massive_api_key_parameter  = aws_ssm_parameter.massive_api_key.name
  alerts_topic_arn           = module.observability.alerts_topic_arn
}

module "observability" {
  source             = "../../modules/observability"
  name               = local.name
  region             = var.region
  alert_email        = var.alert_email
  api_log_group_name = module.app.log_group_name
  instance_id        = module.app.instance_id
  db_instance_id     = module.database.instance_id
  monthly_budget_usd = var.monthly_budget_usd
}

module "github_deploy" {
  source                      = "../../modules/github_deploy"
  name                        = local.name
  region                      = var.region
  github_repository           = var.github_repository
  github_subject_prefix       = var.github_subject_prefix
  repository_arn              = module.app.repository_arn
  instance_arn                = module.app.instance_arn
  web_bucket_arn              = module.storage.web_bucket.arn
  distribution_id             = module.edge.distribution_id
  image_tag_parameter_arn     = aws_ssm_parameter.image_tag.arn
  deploy_config_parameter_arn = aws_ssm_parameter.deploy_config.arn
  lambda_function_arns        = module.jobs.function_arns
}
