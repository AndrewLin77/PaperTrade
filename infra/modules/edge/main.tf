# Edge: one CloudFront distribution is the whole site, so the browser sees a single origin and the
# session cookie, CSRF check and CSP all work as they do locally.
#   /api/*     -> the API host (no caching; cookies, query strings and viewer headers forwarded)
#   /avatars/* -> the media bucket (immutable, cached at the edge)
#   default    -> the web bucket (the built client; unknown paths serve index.html)

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# Every viewer header, cookie and query string except Host, plus CloudFront-Forwarded-Proto, which the
# API needs to know the viewer used HTTPS (secure cookies).
data "aws_cloudfront_origin_request_policy" "all_viewer_except_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

locals {
  # The same policy the API sends (server/src/middleware/security.ts). The page itself comes from S3,
  # so CloudFront has to add it. Uploads go from the browser straight to the media bucket.
  csp = join("; ", [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "connect-src 'self' ${var.upload_origin}",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}

resource "aws_cloudfront_response_headers_policy" "security" {
  name    = "${var.name}-security-headers"
  comment = "CSP and other security headers; responses that already carry them (the API) keep their own"

  security_headers_config {
    content_security_policy {
      content_security_policy = local.csp
      override                = false
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "DENY"
      override     = false
    }
    referrer_policy {
      referrer_policy = "no-referrer"
      override        = false
    }
  }
}

resource "aws_cloudfront_function" "spa_routing" {
  name    = "${var.name}-spa-routing"
  runtime = "cloudfront-js-2.0"
  comment = "Serve index.html for client-side routes"
  publish = true
  code    = file("${path.module}/spa-routing.js")
}

resource "aws_cloudfront_origin_access_control" "s3" {
  name                              = "${var.name}-s3"
  description                       = "CloudFront reads the private web and media buckets"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  comment             = var.name
  default_root_object = "index.html"
  http_version        = "http2and3"
  is_ipv6_enabled     = true
  price_class         = var.price_class

  origin {
    origin_id                = "web"
    domain_name              = var.web_bucket.regional_domain
    origin_access_control_id = aws_cloudfront_origin_access_control.s3.id
  }

  origin {
    origin_id                = "media"
    domain_name              = var.media_bucket.regional_domain
    origin_access_control_id = aws_cloudfront_origin_access_control.s3.id
  }

  # HTTP from CloudFront to the host: an EC2 public DNS name cannot get a public certificate.
  # The security group admits only CloudFront, and viewers always use HTTPS (see the README).
  origin {
    origin_id   = "api"
    domain_name = var.api_origin_domain
    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "http-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 30
      origin_keepalive_timeout = 5
    }
  }

  ordered_cache_behavior {
    path_pattern               = "/api/*"
    target_origin_id           = "api"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    compress                   = true
  }

  ordered_cache_behavior {
    path_pattern               = "/avatars/*"
    target_origin_id           = "media"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    compress                   = true
  }

  default_cache_behavior {
    target_origin_id           = "web"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    compress                   = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_routing.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  # *.cloudfront.net certificate. A custom domain needs an ACM certificate in us-east-1 and an alias.
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# ---- bucket policies: CloudFront (this distribution only) may read; nothing may use plain HTTP ----

locals {
  deny_insecure_transport = {
    for k, b in { web = var.web_bucket, media = var.media_bucket } : k => {
      Sid             = "DenyInsecureTransport"
      Effect          = "Deny"
      Principal       = "*"
      Action          = "s3:*"
      Resource        = [b.arn, "${b.arn}/*"]
      Condition       = { Bool = { "aws:SecureTransport" = "false" } }
    }
  }
}

resource "aws_s3_bucket_policy" "web" {
  bucket = var.web_bucket.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "CloudFrontReadsClient"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${var.web_bucket.arn}/*"
        Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } }
      },
      local.deny_insecure_transport.web,
    ]
  })
}

# Only avatars/ is readable through CloudFront; uploads/ and exports/ need a pre-signed URL.
resource "aws_s3_bucket_policy" "media" {
  bucket = var.media_bucket.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "CloudFrontReadsAvatars"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${var.media_bucket.arn}/avatars/*"
        Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } }
      },
      local.deny_insecure_transport.media,
    ]
  })
}

# Browsers PUT avatar uploads straight to the media bucket from the site's origin.
resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = var.media_bucket.id
  cors_rule {
    allowed_origins = concat(["https://${aws_cloudfront_distribution.site.domain_name}"], var.extra_origins)
    allowed_methods = ["PUT"]
    allowed_headers = ["content-type"]
    max_age_seconds = 3600
  }
}
