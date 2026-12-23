# Jobs: the daily price import, as two Lambdas joined by the raw bucket.
#
#   EventBridge Scheduler (weekdays, evening in New York)
#     -> fetch-prices  (outside the VPC: reaches Massive and SSM)  -> raw/massive/grouped/<date>.json
#          -> S3 event -> load-prices (inside the VPC: reaches RDS, and S3 through the gateway endpoint)
#
# One Lambda can't do both for free: inside the VPC it has no internet without a NAT gateway (about $32
# a month), and outside it can't reach the private database. The split also leaves an archive in S3, so a
# day can be loaded again by copying its file over itself.
#
# Terraform creates the functions with placeholder code and then leaves the code alone: the deploy
# workflow builds lambdas/ and uploads it, the same way it deploys the API image.

data "aws_caller_identity" "current" {}

locals {
  functions = {
    fetch = "${var.name}-fetch-prices"
    load  = "${var.name}-load-prices"
  }
  raw_prefix = "raw/massive/grouped/"
  # verify-full against the RDS bundle that lambdas/build.mjs packages beside the code (/var/task).
  database_url = format(
    "postgres://%s:%s@%s:%d/%s?sslmode=verify-full&sslrootcert=/var/task/rds-ca.pem",
    var.database.username, var.database.password, var.database.address, var.database.port, var.database.database,
  )
  massive_key_arn = "arn:aws:ssm:${var.region}:${data.aws_caller_identity.current.account_id}:parameter${var.massive_api_key_parameter}"
}

# Until the first deploy uploads the real code.
data "archive_file" "placeholder" {
  type        = "zip"
  output_path = "${path.module}/.placeholder.zip"
  source {
    filename = "index.mjs"
    content  = "export const handler = async () => { console.log('No code deployed yet: run the Deploy workflow.'); return {}; };\n"
  }
}

# ---- logs (created first, so they get a retention period) ----

resource "aws_cloudwatch_log_group" "this" {
  for_each          = local.functions
  name              = "/aws/lambda/${each.value}"
  retention_in_days = var.log_retention_days
}

# ---- permissions ----

resource "aws_iam_role" "this" {
  for_each = local.functions
  name     = each.value
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "fetch" {
  name = "fetch-prices"
  role = aws_iam_role.this["fetch"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.this["fetch"].arn}:*"
      },
      {
        Sid      = "ReadMassiveKey"
        Effect   = "Allow"
        Action   = "ssm:GetParameter"
        Resource = local.massive_key_arn
      },
      {
        # GetObject also covers HEAD, which is how it skips days already archived.
        Sid      = "WriteArchive"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "${var.raw_bucket.arn}/${local.raw_prefix}*"
      },
      {
        # Makes a missing object a 404 rather than a 403.
        Sid      = "ListArchive"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = var.raw_bucket.arn
      },
    ]
  })
}

resource "aws_iam_role_policy" "load" {
  name = "load-prices"
  role = aws_iam_role.this["load"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.this["load"].arn}:*"
      },
      {
        Sid      = "ReadArchive"
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = "${var.raw_bucket.arn}/${local.raw_prefix}*"
      },
      {
        Sid      = "ListArchive"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = var.raw_bucket.arn
      },
    ]
  })
}

# Network interfaces in the VPC, which a function there needs to run.
resource "aws_iam_role_policy_attachment" "load_vpc" {
  role       = aws_iam_role.this["load"].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

# ---- network: the loader reaches the database and S3, nothing else ----

resource "aws_security_group" "load" {
  name        = "${var.name}-load-prices"
  description = "Price loader Lambda: PostgreSQL and S3 only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-load-prices" }
}

resource "aws_vpc_security_group_egress_rule" "load_db" {
  security_group_id            = aws_security_group.load.id
  description                  = "PostgreSQL"
  referenced_security_group_id = var.database_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_vpc_security_group_egress_rule" "load_s3" {
  security_group_id = aws_security_group.load.id
  description       = "S3, through the gateway endpoint"
  prefix_list_id    = var.s3_prefix_list_id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

# ---- the functions ----

resource "aws_lambda_function" "fetch" {
  function_name = local.functions.fetch
  description   = "Saves Massive's daily bars for recent trading days to the raw bucket"
  role          = aws_iam_role.this["fetch"].arn
  runtime       = var.runtime
  architectures = ["arm64"]
  handler       = "index.handler"
  memory_size   = 256
  # Massive's free plan allows 5 requests a minute, and a 429 waits a minute before retrying.
  timeout          = 600
  filename         = data.archive_file.placeholder.output_path
  source_code_hash = data.archive_file.placeholder.output_base64sha256

  environment {
    variables = {
      RAW_BUCKET                = var.raw_bucket.id
      MASSIVE_API_KEY_PARAMETER = var.massive_api_key_parameter
      NODE_OPTIONS              = "--enable-source-maps"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.this["fetch"].name
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash] # the deploy workflow owns the code
  }
}

resource "aws_lambda_function" "load" {
  function_name    = local.functions.load
  description      = "Imports a raw price file into PostgreSQL and rebuilds the snapshots"
  role             = aws_iam_role.this["load"].arn
  runtime          = var.runtime
  architectures    = ["arm64"]
  handler          = "index.handler"
  memory_size      = 512
  timeout          = 300
  filename         = data.archive_file.placeholder.output_path
  source_code_hash = data.archive_file.placeholder.output_base64sha256

  vpc_config {
    subnet_ids         = var.subnet_ids
    security_group_ids = [aws_security_group.load.id]
  }

  environment {
    variables = {
      RAW_BUCKET   = var.raw_bucket.id
      DATABASE_URL = local.database_url
      NODE_OPTIONS = "--enable-source-maps"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.this["load"].name
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }

  depends_on = [aws_iam_role_policy_attachment.load_vpc]
}

# A failed run is retried once; the next evening's run catches up on anything still missing.
resource "aws_lambda_function_event_invoke_config" "this" {
  for_each = {
    fetch = aws_lambda_function.fetch.function_name
    load  = aws_lambda_function.load.function_name
  }
  function_name          = each.value
  maximum_retry_attempts = 1
}

# ---- triggers ----

resource "aws_lambda_permission" "s3_invokes_load" {
  statement_id   = "AllowRawBucket"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.load.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = var.raw_bucket.arn
  source_account = data.aws_caller_identity.current.account_id
}

resource "aws_s3_bucket_notification" "raw" {
  bucket = var.raw_bucket.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.load.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = local.raw_prefix
    filter_suffix       = ".json"
  }
  depends_on = [aws_lambda_permission.s3_invokes_load]
}

resource "aws_iam_role" "scheduler" {
  name = "${var.name}-price-schedule"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke-fetch-prices"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lambda:InvokeFunction"
      Resource = aws_lambda_function.fetch.arn
    }]
  })
}

resource "aws_scheduler_schedule" "fetch" {
  name        = "${var.name}-fetch-prices"
  description = "Fetch the day's closing prices after the market closes"
  # New York time, so the run stays after the close through daylight saving changes.
  schedule_expression          = var.schedule
  schedule_expression_timezone = "America/New_York"
  flexible_time_window {
    mode = "OFF"
  }
  target {
    arn      = aws_lambda_function.fetch.arn
    role_arn = aws_iam_role.scheduler.arn
    retry_policy {
      maximum_retry_attempts = 2
    }
  }
}

# ---- alarms: a failed run (after its retry) emails the alerts topic ----

resource "aws_cloudwatch_metric_alarm" "errors" {
  for_each = {
    fetch = aws_lambda_function.fetch.function_name
    load  = aws_lambda_function.load.function_name
  }
  alarm_name          = each.value
  alarm_description   = "${each.value} failed. Its log group /aws/lambda/${each.value} says why."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = each.value }
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
  ok_actions          = [var.alerts_topic_arn]
}
