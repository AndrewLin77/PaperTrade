# Storage: three private buckets. CloudFront reads web and media, with Origin Access Control.
#   web   - the built client (index.html, assets/); replaced on every deploy
#   media - avatars/ (public through CloudFront, immutable), uploads/ (browser PUTs, pre-signed),
#           exports/ (pre-signed downloads). uploads/ and exports/ are temporary and expire after a day.
#   raw   - the price archive, raw/massive/grouped/<date>.json, written and read by the price Lambdas
#           (modules/jobs). Kept, so any day can be loaded again; about 1 MB a trading day.

locals {
  buckets = {
    web   = "${var.name}-web-${var.account_id}"
    media = "${var.name}-media-${var.account_id}"
    raw   = "${var.name}-raw-${var.account_id}"
  }
}

resource "aws_s3_bucket" "this" {
  for_each = local.buckets
  bucket   = each.value
  # All hold rebuildable or user-replaceable data (Massive serves past days again); let terraform
  # destroy empty them.
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "this" {
  for_each                = aws_s3_bucket.this
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.this["media"].id

  # Uploads not saved with an account form within the ticket's 5 minutes are abandoned.
  rule {
    id     = "expire-uploads"
    status = "Enabled"
    filter {
      prefix = "uploads/"
    }
    expiration {
      days = 1
    }
  }

  # Export links last 5 minutes; the files are not needed after that.
  rule {
    id     = "expire-exports"
    status = "Enabled"
    filter {
      prefix = "exports/"
    }
    expiration {
      days = 1
    }
  }

  rule {
    id     = "abort-incomplete-multipart"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# Nothing but the price Lambdas uses the raw bucket, so its policy only refuses plain HTTP. (CloudFront's
# access to web and media is granted in modules/edge, with the same rule.)
resource "aws_s3_bucket_policy" "raw" {
  bucket = aws_s3_bucket.this["raw"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.this["raw"].arn, "${aws_s3_bucket.this["raw"].arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.this]
}
