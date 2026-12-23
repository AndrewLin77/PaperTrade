output "web_bucket" {
  value = {
    id              = aws_s3_bucket.this["web"].id
    arn             = aws_s3_bucket.this["web"].arn
    regional_domain = aws_s3_bucket.this["web"].bucket_regional_domain_name
  }
}

output "media_bucket" {
  value = {
    id              = aws_s3_bucket.this["media"].id
    arn             = aws_s3_bucket.this["media"].arn
    regional_domain = aws_s3_bucket.this["media"].bucket_regional_domain_name
  }
}

output "raw_bucket" {
  value = {
    id  = aws_s3_bucket.this["raw"].id
    arn = aws_s3_bucket.this["raw"].arn
  }
}
