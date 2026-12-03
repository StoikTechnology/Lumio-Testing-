# The edge: API Gateway behind CloudFront + WAF, and the three static sites (journey, dashboard, staff).

# ── API Gateway (HTTP API) → api Lambda (live alias) ─────────────────────────────────
resource "aws_apigatewayv2_api" "api" {
  name          = "${local.name}-api"
  protocol_type = "HTTP"
  tags          = local.tags
}

resource "aws_cloudwatch_log_group" "api_access" {
  name              = "/lumio/${var.environment}/api-access"
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.logs.arn
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_alias.api.invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = 29000
}

resource "aws_apigatewayv2_route" "default" {
  api_id    = aws_apigatewayv2_api.api.id
  route_key = "$default"
  target    = "integrations/${aws_apigatewayv2_integration.api.id}"
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.api.id
  name        = "$default"
  auto_deploy = true
  default_route_settings {
    throttling_burst_limit = local.prod ? 500 : 100
    throttling_rate_limit  = local.prod ? 200 : 50
  }
  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_access.arn
    # No query strings, headers or bodies: only what's needed to trace a request.
    format = jsonencode({ requestId = "$context.requestId", time = "$context.requestTime", method = "$context.httpMethod",
      route = "$context.routeKey", path = "$context.path", status = "$context.status", latency = "$context.responseLatency",
    integrationError = "$context.integrationErrorMessage" })
  }
  tags = local.tags
}

resource "aws_lambda_permission" "apigw" {
  statement_id  = "apigw"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  qualifier     = aws_lambda_alias.api.name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api.execution_arn}/*/*"
}

# ── certificates (CloudFront needs them in us-east-1) ─────────────────────────────────
resource "aws_acm_certificate" "edge" {
  count                     = local.custom ? 1 : 0
  provider                  = aws.us_east_1
  domain_name               = local.host.apply
  subject_alternative_names = [local.host.my, local.host.staff, local.host.api]
  validation_method         = "DNS"
  lifecycle { create_before_destroy = true }
  tags = local.tags
}

resource "aws_route53_record" "cert" {
  for_each = local.custom && var.route53_zone_id != "" ? {
    for o in aws_acm_certificate.edge[0].domain_validation_options : o.domain_name => o
  } : {}
  zone_id = var.route53_zone_id
  name    = each.value.resource_record_name
  type    = each.value.resource_record_type
  records = [each.value.resource_record_value]
  ttl     = 300
}

resource "aws_acm_certificate_validation" "edge" {
  count                   = local.custom && var.route53_zone_id != "" ? 1 : 0
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.edge[0].arn
  validation_record_fqdns = [for r in aws_route53_record.cert : r.fqdn]
}

locals {
  cert_arn = local.custom ? (var.route53_zone_id != "" ? aws_acm_certificate_validation.edge[0].certificate_arn : aws_acm_certificate.edge[0].arn) : null
}

# ── CloudFront function: the real client address, set at the edge (overwrites anything the client sent) ──
resource "aws_cloudfront_function" "client_ip" {
  name    = "${local.name}-client-ip"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var request = event.request;
      request.headers["x-lumio-client-ip"] = { value: event.viewer.ip };
      delete request.headers["x-lumio-origin"];
      return request;
    }
  EOT
}

# ── WAF (CloudFront scope lives in us-east-1) ──────────────────────────────────────
resource "aws_wafv2_ip_set" "staff" {
  count              = length(var.staff_allowed_cidrs) > 0 ? 1 : 0
  provider           = aws.us_east_1
  name               = "${local.name}-staff"
  scope              = "CLOUDFRONT"
  ip_address_version = "IPV4"
  addresses          = var.staff_allowed_cidrs
  tags               = local.tags
}

resource "aws_wafv2_web_acl" "edge" {
  for_each    = toset(["api", "web"])
  provider    = aws.us_east_1
  name        = "${local.name}-${each.key}"
  scope       = "CLOUDFRONT"
  description = "Lumio ${var.environment} ${each.key}"
  default_action {
    allow {}
  }

  # Staff paths: office and VPN only (when addresses are set). For "web", the staff distribution has its own ACL rule below.
  dynamic "rule" {
    for_each = each.key == "api" && length(var.staff_allowed_cidrs) > 0 ? [1] : []
    content {
      name     = "staff-paths-allowlist"
      priority = 0
      action {
        block {}
      }
      statement {
        and_statement {
          statement {
            byte_match_statement {
              search_string         = "/v1/staff/"
              positional_constraint = "STARTS_WITH"
              field_to_match {
                uri_path {}
              }
              # Decode and normalise as the API's server does, so /v1/%73taff/ or /v1//staff/ can't slip past.
              text_transformation {
                priority = 0
                type     = "URL_DECODE"
              }
              text_transformation {
                priority = 1
                type     = "NORMALIZE_PATH"
              }
              text_transformation {
                priority = 2
                type     = "LOWERCASE"
              }
            }
          }
          statement {
            not_statement {
              statement {
                ip_set_reference_statement { arn = aws_wafv2_ip_set.staff[0].arn }
              }
            }
          }
        }
      }
      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${local.name}-${each.key}-staff"
        sampled_requests_enabled   = true
      }
    }
  }

  rule {
    name     = "rate-limit"
    priority = 1
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = each.key == "api" ? 1500 : 3000 # requests per 5 minutes per address
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-rate"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "ip-reputation"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesAmazonIpReputationList"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-reputation"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "common"
    priority = 3
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesCommonRuleSet"
        # Journey saves and uploads are larger than the rule set's 8 KB body limit: counted, not blocked.
        rule_action_override {
          name = "SizeRestrictions_BODY"
          action_to_use {
            count {}
          }
        }
        rule_action_override {
          name = "CrossSiteScripting_BODY"
          action_to_use {
            count {}
          }
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-common"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "known-bad-inputs"
    priority = 4
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-bad-inputs"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "sqli"
    priority = 5
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesSQLiRuleSet"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-sqli"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "anonymous-ip"
    priority = 6
    override_action {
      count {} # VPNs and Tor are counted for review, not blocked: real customers use VPNs
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesAnonymousIpList"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-${each.key}-anonymous"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${local.name}-${each.key}"
    sampled_requests_enabled   = true
  }
  tags = local.tags
}

# Staff site: only the office and VPN (when addresses are set), plus the same managed protections.
resource "aws_wafv2_web_acl" "staff" {
  provider = aws.us_east_1
  name     = "${local.name}-staff-site"
  scope    = "CLOUDFRONT"
  default_action {
    allow {}
  }
  dynamic "rule" {
    for_each = length(var.staff_allowed_cidrs) > 0 ? [1] : []
    content {
      name     = "office-and-vpn-only"
      priority = 0
      action {
        block {}
      }
      statement {
        not_statement {
          statement {
            ip_set_reference_statement { arn = aws_wafv2_ip_set.staff[0].arn }
          }
        }
      }
      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${local.name}-staff-site-allowlist"
        sampled_requests_enabled   = true
      }
    }
  }
  dynamic "rule" {
    for_each = { "common" = 1, "known-bad-inputs" = 2 }
    content {
      name     = rule.key
      priority = rule.value
      override_action {
        none {}
      }
      statement {
        managed_rule_group_statement {
          vendor_name = "AWS"
          name        = rule.key == "common" ? "AWSManagedRulesCommonRuleSet" : "AWSManagedRulesKnownBadInputsRuleSet"
        }
      }
      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${local.name}-staff-site-${rule.key}"
        sampled_requests_enabled   = true
      }
    }
  }
  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${local.name}-staff-site"
    sampled_requests_enabled   = true
  }
  tags = local.tags
}

resource "aws_kms_key" "waf_logs" {
  provider            = aws.us_east_1
  description         = "${local.name}: WAF logs"
  enable_key_rotation = true
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Account", Effect = "Allow", Principal = { AWS = "arn:${data.aws_partition.p.partition}:iam::${local.account}:root" }, Action = "kms:*", Resource = "*" },
      { Sid    = "Logs", Effect = "Allow", Principal = { Service = "logs.us-east-1.amazonaws.com" },
        Action = ["kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:Describe*"], Resource = "*",
      Condition = { ArnLike = { "kms:EncryptionContext:aws:logs:arn" = "arn:${data.aws_partition.p.partition}:logs:us-east-1:${local.account}:log-group:*" } } },
    ]
  })
}

resource "aws_cloudwatch_log_group" "waf" {
  provider          = aws.us_east_1
  name              = "aws-waf-logs-${local.name}" # WAF requires the aws-waf-logs- prefix
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.waf_logs.arn
}

resource "aws_wafv2_web_acl_logging_configuration" "edge" {
  for_each                = merge(aws_wafv2_web_acl.edge, { staff = aws_wafv2_web_acl.staff })
  provider                = aws.us_east_1
  resource_arn            = each.value.arn
  log_destination_configs = [aws_cloudwatch_log_group.waf.arn]
  redacted_fields {
    single_header { name = "authorization" }
  }
  redacted_fields {
    single_header { name = "cookie" }
  }
  # The applicant portal's credentials (director and joint applicant links).
  redacted_fields {
    single_header { name = "x-party-token" }
  }
  redacted_fields {
    single_header { name = "x-portal-session" }
  }
  logging_filter {
    default_behavior = "DROP"
    filter {
      behavior    = "KEEP"
      requirement = "MEETS_ANY"
      condition {
        action_condition { action = "BLOCK" }
      }
      condition {
        action_condition { action = "COUNT" }
      }
    }
  }
}

# ── CloudFront: the API ────────────────────────────────────────────────────────
data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_origin_request_policy" "all_but_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

resource "aws_cloudfront_response_headers_policy" "api" {
  name = "${local.name}-api"
  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 63072000
      include_subdomains         = true
      preload                    = true
      override                   = true
    }
    content_type_options { override = true }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "no-referrer"
      override        = true
    }
  }
}

resource "aws_cloudfront_distribution" "api" {
  enabled         = true
  comment         = "${local.name} API"
  aliases         = local.custom ? [local.host.api] : []
  price_class     = "PriceClass_All"
  http_version    = "http2and3"
  is_ipv6_enabled = true
  web_acl_id      = aws_wafv2_web_acl.edge["api"].arn

  origin {
    origin_id   = "apigw"
    domain_name = replace(aws_apigatewayv2_api.api.api_endpoint, "https://", "")
    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "https-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 30
      origin_keepalive_timeout = 5
    }
    # The secret the API checks (OriginVerify): requests that skip CloudFront don't have it.
    custom_header {
      name  = "X-Lumio-Origin"
      value = random_password.origin.result
    }
  }

  default_cache_behavior {
    target_origin_id           = "apigw"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_but_host.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.api.id
    compress                   = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.client_ip.arn
    }
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    cloudfront_default_certificate = !local.custom
    acm_certificate_arn            = local.cert_arn
    ssl_support_method             = local.custom ? "sni-only" : null
    minimum_protocol_version       = local.custom ? "TLSv1.2_2021" : "TLSv1"
  }

  logging_config {
    bucket          = aws_s3_bucket.logs.bucket_domain_name
    prefix          = "cloudfront/api/"
    include_cookies = false
  }
  tags = local.tags
}

# ── the static sites ──────────────────────────────────────────────────────────
locals {
  sites = {
    apply = { comment = "Customer journey", acl = aws_wafv2_web_acl.edge["web"].arn }
    my    = { comment = "Customer dashboard", acl = aws_wafv2_web_acl.edge["web"].arn }
    staff = { comment = "Aion staff workspace", acl = aws_wafv2_web_acl.staff.arn }
  }
  cognito_origin = "https://${aws_cognito_user_pool_domain.staff.domain}.auth.${var.region}.amazoncognito.com"
  # Content Security Policy: the sites' own files, the API, Google Fonts; uploads to the documents bucket.
  csp = join("; ", [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' https://maps.googleapis.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.ggpht.com",
    "connect-src 'self' https://${local.custom ? local.host.api : aws_cloudfront_distribution.api.domain_name} https://${aws_s3_bucket.documents.bucket_regional_domain_name} ${local.cognito_origin} https://cognito-idp.${var.region}.amazonaws.com https://maps.googleapis.com https://places.googleapis.com https://nominatim.openstreetmap.org https://abr.business.gov.au",
    "frame-ancestors 'none'",
    "form-action 'self' https://${aws_s3_bucket.documents.bucket_regional_domain_name} ${local.cognito_origin}",
    "base-uri 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ])
}

resource "aws_s3_bucket" "web" {
  for_each = local.sites
  bucket   = "${local.name}-web-${each.key}-${local.account}"
  tags     = local.tags
}

resource "aws_s3_bucket_ownership_controls" "web" {
  for_each = aws_s3_bucket.web
  bucket   = each.value.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_public_access_block" "web" {
  for_each                = aws_s3_bucket.web
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "web" {
  for_each = aws_s3_bucket.web
  bucket   = each.value.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  for_each = aws_s3_bucket.web
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_logging" "web" {
  for_each      = aws_s3_bucket.web
  bucket        = each.value.id
  target_bucket = aws_s3_bucket.logs.id
  target_prefix = "web-${each.key}/"
}

resource "aws_s3_bucket_lifecycle_configuration" "web" {
  for_each = aws_s3_bucket.web
  bucket   = each.value.id
  rule {
    id     = "old-releases"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 90 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "${local.name}-web"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_response_headers_policy" "web" {
  name = "${local.name}-web"
  security_headers_config {
    content_security_policy {
      content_security_policy = local.csp
      override                = true
    }
    strict_transport_security {
      access_control_max_age_sec = 63072000
      include_subdomains         = true
      preload                    = true
      override                   = true
    }
    content_type_options { override = true }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
  }
  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()"
      override = true
    }
    items {
      header   = "Cross-Origin-Opener-Policy"
      value    = "same-origin"
      override = true
    }
  }
}

# Single page apps: unknown paths serve index.html (the journey and dashboard route in the browser).
resource "aws_cloudfront_function" "spa" {
  name    = "${local.name}-spa"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var r = event.request;
      if (r.uri.endsWith("/")) { r.uri += "index.html"; }
      else if (r.uri.lastIndexOf(".") < r.uri.lastIndexOf("/")) { r.uri += "/index.html"; }
      return r;
    }
  EOT
}

resource "aws_cloudfront_distribution" "web" {
  for_each            = local.sites
  enabled             = true
  comment             = "${local.name} ${each.value.comment}"
  aliases             = local.custom ? [local.host[each.key]] : []
  default_root_object = "index.html"
  price_class         = "PriceClass_All"
  http_version        = "http2and3"
  is_ipv6_enabled     = true
  web_acl_id          = each.value.acl

  origin {
    origin_id                = "s3"
    domain_name              = aws_s3_bucket.web[each.key].bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  default_cache_behavior {
    target_origin_id           = "s3"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.web.id
    compress                   = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa.arn
    }
  }

  custom_error_response {
    error_code            = 403
    response_code         = 404
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    cloudfront_default_certificate = !local.custom
    acm_certificate_arn            = local.cert_arn
    ssl_support_method             = local.custom ? "sni-only" : null
    minimum_protocol_version       = local.custom ? "TLSv1.2_2021" : "TLSv1"
  }

  logging_config {
    bucket          = aws_s3_bucket.logs.bucket_domain_name
    prefix          = "cloudfront/${each.key}/"
    include_cookies = false
  }
  tags = local.tags
}

resource "aws_s3_bucket_policy" "web" {
  for_each = aws_s3_bucket.web
  bucket   = each.value.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid      = "CloudFrontRead", Effect = "Allow", Principal = { Service = "cloudfront.amazonaws.com" }, Action = "s3:GetObject",
        Resource = "${each.value.arn}/*",
      Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.web[each.key].arn } } },
      { Sid = "TlsOnly", Effect = "Deny", Principal = "*", Action = "s3:*", Resource = [each.value.arn, "${each.value.arn}/*"],
      Condition = { Bool = { "aws:SecureTransport" = "false" } } },
    ]
  })
}

# ── DNS ───────────────────────────────────────────────────────────────────────
resource "aws_route53_record" "sites" {
  for_each = local.custom && var.route53_zone_id != "" ? merge(
    { for k in keys(local.sites) : k => aws_cloudfront_distribution.web[k] },
    { api = aws_cloudfront_distribution.api }
  ) : {}
  zone_id = var.route53_zone_id
  name    = local.host[each.key]
  type    = "A"
  alias {
    name                   = each.value.domain_name
    zone_id                = each.value.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "sites_v6" {
  for_each = aws_route53_record.sites
  zone_id  = var.route53_zone_id
  name     = each.value.name
  type     = "AAAA"
  alias {
    name                   = each.value.alias[0].name
    zone_id                = each.value.alias[0].zone_id
    evaluate_target_health = false
  }
}
