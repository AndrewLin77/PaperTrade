# Storage: two private buckets. Nobody reads them directly; CloudFront does, with Origin Access Control.
#   web   - the built client (index.html, assets/); replaced on every deploy
#   media - avatars/ (public through CloudFront, immutable), uploads/ (browser PUTs, pre-signed),
#           exports/ (pre-signed downloads). uploads/ and exports/ are temporary and expire after a day.

locals {
  buckets = {
    web   = "${var.name}-web-${var.account_id}"
    media = "${var.name}-media-${var.account_id}"
  }
}

resource "aws_s3_bucket" "this" {
  for_each = local.buckets
  bucket   = each.value
  # Both hold only rebuildable or user-replaceable data; let terraform destroy empty them.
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
