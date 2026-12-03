# A full plan with mocked providers: no AWS account or credentials needed (tofu test / terraform test).
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012", arn = "arn:aws:iam::123456789012:root", user_id = "x" }
  }
  mock_data "aws_partition" {
    defaults = { partition = "aws", dns_suffix = "amazonaws.com" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["ap-southeast-2a", "ap-southeast-2b", "ap-southeast-2c"] }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:ap-southeast-2:123456789012:t" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:ap-southeast-2:123456789012:log-group:g" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/r" }
  }
  mock_resource "aws_kms_key" {
    defaults = { arn = "arn:aws:kms:ap-southeast-2:123456789012:key/k" }
  }
  mock_resource "aws_secretsmanager_secret" {
    defaults = { arn = "arn:aws:secretsmanager:ap-southeast-2:123456789012:secret:s" }
  }
  mock_resource "aws_wafv2_web_acl" {
    defaults = { arn = "arn:aws:wafv2:us-east-1:123456789012:global/webacl/w/1" }
  }
  mock_resource "aws_wafv2_ip_set" {
    defaults = { arn = "arn:aws:wafv2:us-east-1:123456789012:global/ipset/i/1" }
  }
  mock_resource "aws_cognito_user_pool" {
    defaults = { arn = "arn:aws:cognito-idp:ap-southeast-2:123456789012:userpool/p", id = "ap-southeast-2_abcDEF123" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = { arn = "arn:aws:acm:us-east-1:123456789012:certificate/c" }
  }
  mock_resource "aws_cloudfront_function" {
    defaults = { arn = "arn:aws:cloudfront::123456789012:function/f" }
  }
  mock_resource "aws_sesv2_configuration_set" {
    defaults = { arn = "arn:aws:ses:ap-southeast-2:123456789012:configuration-set/c" }
  }
  mock_resource "aws_lambda_alias" {
    defaults = { arn = "arn:aws:lambda:ap-southeast-2:123456789012:function:f:live" }
  }
  mock_resource "aws_iam_openid_connect_provider" {
    defaults = { arn = "arn:aws:iam::123456789012:oidc-provider/x" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:ap-southeast-2:123456789012:function:f", invoke_arn = "arn:aws:apigateway:ap-southeast-2:lambda:path/2015-03-31/functions/arn:aws:lambda:ap-southeast-2:123456789012:function:f/invocations", version = "1" }
  }
  mock_resource "aws_sqs_queue" {
    defaults = { arn = "arn:aws:sqs:ap-southeast-2:123456789012:q", url = "https://sqs.ap-southeast-2.amazonaws.com/123456789012/q" }
  }
  mock_resource "aws_rds_cluster" {
    defaults = { arn = "arn:aws:rds:ap-southeast-2:123456789012:cluster:c", cluster_resource_id = "cluster-ABC", endpoint = "c.cluster-x.ap-southeast-2.rds.amazonaws.com", master_user_secret = [{ secret_arn = "arn:aws:secretsmanager:ap-southeast-2:123456789012:secret:rds!cluster-x", kms_key_id = "k", secret_status = "active" }] }
  }
  mock_resource "aws_elasticache_serverless_cache" {
    defaults = { endpoint = [{ address = "cache.serverless.apse2.cache.amazonaws.com", port = 6379 }] }
  }
  mock_resource "aws_sesv2_email_identity" {
    defaults = { arn = "arn:aws:ses:ap-southeast-2:123456789012:identity/x" }
  }
  mock_resource "aws_apigatewayv2_api" {
    defaults = { api_endpoint = "https://abc123.execute-api.ap-southeast-2.amazonaws.com", execution_arn = "arn:aws:execute-api:ap-southeast-2:123456789012:abc123" }
  }
  mock_resource "aws_lambda_function_url" {
    defaults = { function_url = "https://xyz.lambda-url.ap-southeast-2.on.aws/" }
  }
  mock_resource "aws_cloudfront_distribution" {
    defaults = { domain_name = "d111111abcdef8.cloudfront.net", hosted_zone_id = "Z2FDTNDATAQYW2" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::b", bucket_regional_domain_name = "bucket.s3.ap-southeast-2.amazonaws.com", bucket_domain_name = "bucket.s3.amazonaws.com" }
  }
}

mock_provider "aws" {
  alias = "us_east_1"
  mock_resource "aws_wafv2_web_acl" {
    defaults = { arn = "arn:aws:wafv2:us-east-1:123456789012:global/webacl/w/1" }
  }
  mock_resource "aws_wafv2_ip_set" {
    defaults = { arn = "arn:aws:wafv2:us-east-1:123456789012:global/ipset/i/1" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:us-east-1:123456789012:log-group:aws-waf-logs-x" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = { arn = "arn:aws:acm:us-east-1:123456789012:certificate/c" }
  }
}

mock_provider "random" {}

variables {
  alarm_email = "alerts@example.com"
  images = {
    api  = "123456789012.dkr.ecr.ap-southeast-2.amazonaws.com/lumio-api-lambda@sha256:0000000000000000000000000000000000000000000000000000000000000000"
    jobs = "123456789012.dkr.ecr.ap-southeast-2.amazonaws.com/lumio-jobs-lambda@sha256:0000000000000000000000000000000000000000000000000000000000000000"
    llm  = "123456789012.dkr.ecr.ap-southeast-2.amazonaws.com/lumio-llm-lambda@sha256:0000000000000000000000000000000000000000000000000000000000000000"
  }
}

run "staging_without_a_domain" {
  command = plan
  variables {
    environment    = "staging"
    aurora_min_acu = 0
  }
  assert {
    condition     = aws_rds_cluster.main.storage_encrypted && aws_rds_cluster.main.iam_database_authentication_enabled && aws_rds_cluster.main.manage_master_user_password
    error_message = "Aurora must be encrypted, use IAM auth and an RDS-managed admin password"
  }
  assert {
    condition     = length(aws_rds_cluster_instance.main) == 1 && !aws_rds_cluster.main.deletion_protection
    error_message = "Staging runs one instance"
  }
  assert {
    condition     = aws_lambda_function_url.llm.authorization_type == "AWS_IAM"
    error_message = "The LLM service must require IAM-signed requests"
  }
  assert {
    condition     = aws_cognito_user_pool.staff.mfa_configuration == "ON" && aws_cognito_user_pool.staff.admin_create_user_config[0].allow_admin_create_user_only
    error_message = "Staff sign-in needs MFA and admin-created accounts only"
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["DATABASE_IAM_AUTH"] == "true" && !strcontains(aws_lambda_function.api.environment[0].variables["DATABASE_URL"], ":5432/lumio?ssl=require") == false
    error_message = "The API uses IAM auth over TLS"
  }
  assert {
    condition     = alltrue([for k, v in aws_lambda_function.api.environment[0].variables : !can(regex("(?i)(password|secret_key|api_key)", k))])
    error_message = "No secrets in Lambda environment variables"
  }
}

run "production_with_a_domain" {
  command = plan
  variables {
    environment         = "production"
    domain              = "lumio.finance"
    route53_zone_id     = "Z0123456789"
    staff_allowed_cidrs = ["203.0.113.10/32"]
    aurora_min_acu      = 0.5
    aurora_max_acu      = 16
    nat_gateways        = 3
  }
  assert {
    condition     = length(aws_rds_cluster_instance.main) == 2 && aws_rds_cluster.main.deletion_protection && aws_rds_cluster.main.backup_retention_period == 35
    error_message = "Production: two instances, deletion protection, 35 days of backups"
  }
  assert {
    condition     = length(aws_nat_gateway.main) == 3 && length(aws_subnet.private) == 3
    error_message = "Production spans three zones"
  }
  assert {
    condition     = length(aws_wafv2_ip_set.staff) == 1
    error_message = "Staff paths are limited to the office and VPN"
  }
  assert {
    condition     = aws_cloudfront_distribution.api.viewer_certificate[0].minimum_protocol_version == "TLSv1.2_2021"
    error_message = "TLS 1.2 or later at the edge"
  }
}
