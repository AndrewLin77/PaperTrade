# The role GitHub Actions assumes to deploy (OIDC: no AWS keys stored in GitHub).
# Only workflow jobs in this repository's "production" environment can assume it, and it can do only
# what a deploy needs: push the API image, point the host at it, publish the client.

data "aws_caller_identity" "current" {}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_role" "deploy" {
  name                 = "${var.name}-github-deploy"
  description          = "Assumed by GitHub Actions in ${var.github_repository} (environment ${var.github_environment})"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "${local.subject_prefix}:environment:${var.github_environment}"
        }
      }
    }]
  })
}

locals {
  account_id     = data.aws_caller_identity.current.account_id
  subject_prefix = coalesce(var.github_subject_prefix, "repo:${var.github_repository}")
}

resource "aws_iam_role_policy" "deploy" {
  name = "deploy"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadDeployConfig"
        Effect   = "Allow"
        Action   = "ssm:GetParameter"
        Resource = var.deploy_config_parameter_arn
      },
      {
        Sid      = "SetReleasedImage"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:PutParameter"]
        Resource = var.image_tag_parameter_arn
      },
      {
        Sid      = "EcrLogin"
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Sid    = "PushApiImage"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
          "ecr:DescribeImages", "ecr:GetDownloadUrlForLayer", "ecr:InitiateLayerUpload",
          "ecr:PutImage", "ecr:UploadLayerPart",
        ]
        Resource = var.repository_arn
      },
      {
        # Run the deploy script on the API host, and nowhere else.
        Sid    = "RunDeployOnHost"
        Effect = "Allow"
        Action = "ssm:SendCommand"
        Resource = [
          var.instance_arn,
          "arn:aws:ssm:${var.region}::document/AWS-RunShellScript",
        ]
      },
      {
        Sid      = "WatchDeploy"
        Effect   = "Allow"
        Action   = ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"]
        Resource = "*"
      },
      {
        Sid      = "PublishClient"
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:DeleteObject"]
        Resource = "${var.web_bucket_arn}/*"
      },
      {
        Sid      = "ListClient"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = var.web_bucket_arn
      },
      {
        # The price Lambdas' code (lambdas/), built and uploaded with each release.
        Sid      = "PublishPriceJobs"
        Effect   = "Allow"
        Action   = ["lambda:UpdateFunctionCode", "lambda:GetFunction", "lambda:GetFunctionConfiguration"]
        Resource = var.lambda_function_arns
      },
      {
        Sid      = "RefreshEdge"
        Effect   = "Allow"
        Action   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
        Resource = "arn:aws:cloudfront::${local.account_id}:distribution/${var.distribution_id}"
      },
    ]
  })
}
