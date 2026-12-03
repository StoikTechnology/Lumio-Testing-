# One Lumio environment on AWS (ap-southeast-2), serverless:
#
#   CloudFront + WAF ─► API Gateway (HTTP API) ─► Lambda: api (FastAPI, Lambda Web Adapter)
#                                                  │  in private subnets, IAM auth to Aurora
#        S3 (OAC) ◄── CloudFront + WAF: apply. (journey), my. (dashboard), staff. (Aion)
#   Lambda: worker  ◄── SQS (wake-ups) + EventBridge Scheduler (every 2 minutes)
#   Lambda: migrate (invoked by the deploy workflow before traffic moves)
#   Lambda: llm (Anika, Claude) behind a function URL with AWS_IAM auth: only the API's role may call it
#   Aurora PostgreSQL 16 Serverless v2 · ElastiCache Serverless (Valkey, TLS) · S3 documents (KMS)
#   Secrets Manager · KMS · Cognito (staff, MFA) · SES · SNS SMS · CloudWatch alarms
#
# Nothing listens on the public internet except CloudFront. The API refuses requests without the
# origin secret CloudFront adds (OriginVerify), so the WAF can't be bypassed via the execute-api URL.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source                = "hashicorp/aws"
      version               = "~> 6.0"
      configuration_aliases = [aws.us_east_1]
    }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

data "aws_caller_identity" "me" {}
data "aws_partition" "p" {}
data "aws_availability_zones" "az" { state = "available" }

locals {
  name    = "lumio-${var.environment}"
  account = data.aws_caller_identity.me.account_id
  prod    = var.environment == "production"
  azs     = slice(data.aws_availability_zones.az.names, 0, local.prod ? 3 : 2)
  custom  = var.domain != ""
  host = {
    apply = local.custom ? "${var.hostnames.apply}.${var.domain}" : ""
    my    = local.custom ? "${var.hostnames.my}.${var.domain}" : ""
    staff = local.custom ? "${var.hostnames.staff}.${var.domain}" : ""
    api   = local.custom ? "${var.hostnames.api}.${var.domain}" : ""
  }
  # The public origins, once the distributions exist (custom names, else CloudFront's own).
  origin = {
    apply = "https://${local.custom ? local.host.apply : aws_cloudfront_distribution.web["apply"].domain_name}"
    my    = "https://${local.custom ? local.host.my : aws_cloudfront_distribution.web["my"].domain_name}"
    staff = "https://${local.custom ? local.host.staff : aws_cloudfront_distribution.web["staff"].domain_name}"
    api   = "https://${local.custom ? local.host.api : aws_cloudfront_distribution.api.domain_name}"
  }
  tags = { Project = "lumio", Environment = var.environment }
}
