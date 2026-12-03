# Alarms to email (SNS), and the settings the deploy workflow reads (SSM, never secrets).

resource "aws_sns_topic" "alarms" {
  name              = "${local.name}-alarms"
  kms_master_key_id = aws_kms_key.alarms.id
  tags              = local.tags
}

resource "aws_kms_key" "alarms" {
  description         = "${local.name}: alarm topic"
  enable_key_rotation = true
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Account", Effect = "Allow", Principal = { AWS = "arn:${data.aws_partition.p.partition}:iam::${local.account}:root" }, Action = "kms:*", Resource = "*" },
      { Sid = "Services", Effect = "Allow", Principal = { Service = ["cloudwatch.amazonaws.com", "ses.amazonaws.com"] },
      Action = ["kms:Decrypt", "kms:GenerateDataKey*"], Resource = "*" },
    ]
  })
}

resource "aws_sns_topic_policy" "alarms" {
  arn = aws_sns_topic.alarms.arn
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "CloudWatch", Effect = "Allow", Principal = { Service = "cloudwatch.amazonaws.com" }, Action = "sns:Publish", Resource = aws_sns_topic.alarms.arn,
      Condition = { StringEquals = { "aws:SourceAccount" = local.account } } },
      { Sid = "Ses", Effect = "Allow", Principal = { Service = "ses.amazonaws.com" }, Action = "sns:Publish", Resource = aws_sns_topic.alarms.arn,
      Condition = { StringEquals = { "aws:SourceAccount" = local.account } } },
    ]
  })
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

locals {
  fn_alarms = {
    api    = { fn = aws_lambda_function.api.function_name, errors = 5 }
    worker = { fn = aws_lambda_function.worker.function_name, errors = 3 }
    llm    = { fn = aws_lambda_function.llm.function_name, errors = 5 }
  }
}

resource "aws_cloudwatch_metric_alarm" "fn_errors" {
  for_each            = local.fn_alarms
  alarm_name          = "${local.name}-${each.key}-errors"
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = each.value.fn }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.value.errors
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "fn_throttles" {
  for_each            = local.fn_alarms
  alarm_name          = "${local.name}-${each.key}-throttles"
  namespace           = "AWS/Lambda"
  metric_name         = "Throttles"
  dimensions          = { FunctionName = each.value.fn }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "${local.name}-api-5xx"
  namespace           = "AWS/ApiGateway"
  metric_name         = "5xx"
  dimensions          = { ApiId = aws_apigatewayv2_api.api.id, Stage = "$default" }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "api_latency" {
  alarm_name          = "${local.name}-api-p95-latency"
  namespace           = "AWS/ApiGateway"
  metric_name         = "Latency"
  dimensions          = { ApiId = aws_apigatewayv2_api.api.id, Stage = "$default" }
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 3
  threshold           = 3000
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "dlq" {
  alarm_name          = "${local.name}-jobs-dlq"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = aws_sqs_queue.jobs_dlq.name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

# Dead jobs (a notification or extraction gave up): the worker logs "dead" in its result field.
resource "aws_cloudwatch_log_metric_filter" "dead_jobs" {
  name           = "${local.name}-dead-jobs"
  log_group_name = aws_cloudwatch_log_group.fn["worker"].name
  pattern        = "{ $.msg = \"*failed*\" && $.level = \"WARNING\" }"
  metric_transformation {
    name      = "JobFailures"
    namespace = "Lumio/${var.environment}"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "job_failures" {
  alarm_name          = "${local.name}-job-failures"
  namespace           = "Lumio/${var.environment}"
  metric_name         = "JobFailures"
  statistic           = "Sum"
  period              = 900
  evaluation_periods  = 1
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "db_acu" {
  alarm_name          = "${local.name}-db-capacity"
  namespace           = "AWS/RDS"
  metric_name         = "ServerlessDatabaseCapacity"
  dimensions          = { DBClusterIdentifier = aws_rds_cluster.main.cluster_identifier }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = var.aurora_max_acu * 0.9
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "waf_blocks" {
  provider            = aws.us_east_1
  alarm_name          = "${local.name}-waf-blocks"
  namespace           = "AWS/WAFV2"
  metric_name         = "BlockedRequests"
  dimensions          = { WebACL = aws_wafv2_web_acl.edge["api"].name, Rule = "ALL" }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 500
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
}

# ── settings for the deploy workflow (names and URLs; no secrets) ───────────────────────
resource "aws_ssm_parameter" "deploy" {
  for_each = {
    "functions/api"           = aws_lambda_function.api.function_name
    "functions/worker"        = aws_lambda_function.worker.function_name
    "functions/migrate"       = aws_lambda_function.migrate.function_name
    "functions/llm"           = aws_lambda_function.llm.function_name
    "web/apply/bucket"        = aws_s3_bucket.web["apply"].id
    "web/my/bucket"           = aws_s3_bucket.web["my"].id
    "web/staff/bucket"        = aws_s3_bucket.web["staff"].id
    "web/apply/distribution"  = aws_cloudfront_distribution.web["apply"].id
    "web/my/distribution"     = aws_cloudfront_distribution.web["my"].id
    "web/staff/distribution"  = aws_cloudfront_distribution.web["staff"].id
    "urls/api"                = local.origin.api
    "urls/apply"              = local.origin.apply
    "urls/my"                 = local.origin.my
    "urls/staff"              = local.origin.staff
    "staff/cognito_domain"    = local.cognito_origin
    "staff/cognito_client_id" = aws_cognito_user_pool_client.staff.id
  }
  name  = "/lumio/${var.environment}/deploy/${each.key}"
  type  = "String"
  value = each.value
  tags  = local.tags
}
