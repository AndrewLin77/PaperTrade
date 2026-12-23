# Runtime configuration in SSM Parameter Store (standard parameters are free).
#
#   <prefix>/env/*        the API container's environment; the host reads the whole path at each deploy
#                         (DATABASE_URL is written by the database module)
#   <prefix>/image-tag    the released image; the deploy workflow sets it, the host runs it
#   <prefix>/deploy-config  names the deploy workflow needs, so GitHub stores only the role ARN

resource "random_password" "session_secret" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "session_secret" {
  name        = "${local.parameter_prefix}/env/SESSION_SECRET"
  description = "Signs session cookies"
  type        = "SecureString"
  value       = random_password.session_secret.result
}

locals {
  plain_env = {
    # One proxy (CloudFront) in front; its CloudFront-Forwarded-Proto marks HTTPS requests.
    TRUST_PROXY = "1"
    # The CSRF check compares Origin with this, since CloudFront sends the API host's own Host header.
    ALLOWED_ORIGINS = module.edge.site_url
    S3_BUCKET       = module.storage.media_bucket.id
    S3_REGION       = var.region
    LOG_LEVEL       = var.log_level
    # The sample accounts' passwords are in the README: on the public site they can look, not change.
    DEMO_READ_ONLY = "true"
  }
}

resource "aws_ssm_parameter" "env" {
  for_each = local.plain_env
  name     = "${local.parameter_prefix}/env/${each.key}"
  type     = "String"
  value    = each.value
}

resource "aws_ssm_parameter" "image_tag" {
  name        = "${local.parameter_prefix}/image-tag"
  description = "API image tag (git commit) the host runs; set by the deploy workflow"
  type        = "String"
  value       = "none"
  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "deploy_config" {
  name        = "${local.parameter_prefix}/deploy-config"
  description = "Resource names for .github/workflows/deploy.yml"
  type        = "String"
  value = jsonencode({
    region             = var.region
    repository_url     = module.app.repository_url
    instance_id        = module.app.instance_id
    web_bucket         = module.storage.web_bucket.id
    distribution_id    = module.edge.distribution_id
    image_tag_param    = aws_ssm_parameter.image_tag.name
    site_url           = module.edge.site_url
    api_log_group_name = module.app.log_group_name
    # lambdas/dist/<folder> => function, for the step that uploads the code.
    price_functions = {
      fetch-prices = module.jobs.fetch_function_name
      load-prices  = module.jobs.load_function_name
    }
  })
}

# The Massive API key, for fetch-prices. Terraform creates it with a placeholder and never reads it back,
# so the key stays out of tfvars and state: put it in with aws ssm put-parameter (infra/README.md). Not
# under env/, so the API container never sees it.
resource "aws_ssm_parameter" "massive_api_key" {
  name        = "${local.parameter_prefix}/massive-api-key"
  description = "Massive API key for the fetch-prices Lambda; set by hand"
  type        = "SecureString"
  value       = "change-me"
  lifecycle {
    ignore_changes = [value]
  }
}
