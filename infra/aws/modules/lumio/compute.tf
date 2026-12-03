# Lambdas, their roles (least privilege), secrets, the job queue and the schedule.

# ── secrets ─────────────────────────────────────────────────────────────────
# generated: values Terraform creates (cache password, origin secret, LLM service token, the URLs).
# operator:  values a person puts in with scripts/init-secrets.sh and never in Terraform state
#            (DATA_KEYS, LOOKUP_KEY, ANTHROPIC_API_KEY, ABR_GUID, ORIGOID_*, ETHERSCAN_API_KEY, provider keys).
resource "random_password" "origin" {
  length  = 48
  special = false
}

resource "random_password" "llm_token" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "generated" {
  name       = "lumio/${var.environment}/generated"
  kms_key_id = aws_kms_key.data.arn
  tags       = local.tags
}

resource "aws_secretsmanager_secret_version" "generated" {
  secret_id = aws_secretsmanager_secret.generated.id
  secret_string = jsonencode({
    REDIS_URL             = "rediss://lumio:${random_password.cache.result}@${aws_elasticache_serverless_cache.main.endpoint[0].address}:${aws_elasticache_serverless_cache.main.endpoint[0].port}/0"
    ORIGIN_VERIFY_SECRETS = random_password.origin.result
    LLM_SERVICE_TOKEN     = random_password.llm_token.result
    SERVICE_TOKEN         = random_password.llm_token.result                                     # the LLM service's name for the same value
    CORS_ORIGINS          = join(",", [local.origin.apply, local.origin.my, local.origin.staff]) # comma-separated, as the API reads it
    PORTAL_BASE_URL       = local.origin.apply
    BANK_RETURN_URL       = local.origin.apply
    DASHBOARD_URL         = local.origin.my
    # In the secret rather than the function's environment: the client depends on the staff site's address,
    # which depends on the API, so this keeps the dependency graph acyclic.
    STAFF_OIDC_ISSUER   = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.staff.id}"
    STAFF_OIDC_AUDIENCE = aws_cognito_user_pool_client.staff.id
  })
}

resource "aws_secretsmanager_secret" "operator" {
  name       = "lumio/${var.environment}/operator"
  kms_key_id = aws_kms_key.data.arn
  tags       = local.tags
}

# ── log groups ──────────────────────────────────────────────────────────────
resource "aws_cloudwatch_log_group" "fn" {
  for_each          = toset(["api", "worker", "migrate", "llm"])
  name              = "/aws/lambda/${local.name}-${each.key}"
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.logs.arn
  tags              = local.tags
}

# ── roles ──────────────────────────────────────────────────────────────────
data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${local.name}-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
  tags               = local.tags
}

resource "aws_iam_role" "jobs" {
  name               = "${local.name}-jobs"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
  tags               = local.tags
}

resource "aws_iam_role" "migrate" {
  name               = "${local.name}-migrate"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
  tags               = local.tags
}

resource "aws_iam_role" "llm" {
  name               = "${local.name}-llm"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
  tags               = local.tags
}

resource "aws_iam_role_policy_attachment" "vpc" {
  for_each   = { api = aws_iam_role.api.name, jobs = aws_iam_role.jobs.name, migrate = aws_iam_role.migrate.name, llm = aws_iam_role.llm.name }
  role       = each.value
  policy_arn = "arn:${data.aws_partition.p.partition}:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

# Active tracing: Lambda checks at create time that the role may write trace segments.
resource "aws_iam_role_policy_attachment" "xray" {
  for_each   = { api = aws_iam_role.api.name, jobs = aws_iam_role.jobs.name, migrate = aws_iam_role.migrate.name, llm = aws_iam_role.llm.name }
  role       = each.value
  policy_arn = "arn:${data.aws_partition.p.partition}:iam::aws:policy/AWSXRayDaemonWriteAccess"
}

locals {
  db_user_arn = "arn:${data.aws_partition.p.partition}:rds-db:${var.region}:${local.account}:dbuser:${aws_rds_cluster.main.cluster_resource_id}/lumio_app"
  app_secrets = [aws_secretsmanager_secret.generated.arn, aws_secretsmanager_secret.operator.arn]
}

# The API and the worker: their own secrets, the documents bucket, the queue, SES and SNS SMS, the LLM
# function URL, and the database as lumio_app. Nothing else.
data "aws_iam_policy_document" "app" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.fn["api"].arn}:*", "${aws_cloudwatch_log_group.fn["worker"].arn}:*"]
  }
  statement {
    sid       = "Secrets"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = local.app_secrets
  }
  statement {
    sid       = "Kms"
    actions   = ["kms:Decrypt", "kms:GenerateDataKey"]
    resources = [aws_kms_key.data.arn]
  }
  statement {
    sid       = "Documents"
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.documents.arn}/*"]
  }
  statement {
    sid       = "Database"
    actions   = ["rds-db:connect"]
    resources = [local.db_user_arn]
  }
  statement {
    sid       = "Queue"
    actions   = ["sqs:SendMessage", "sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"]
    resources = [aws_sqs_queue.jobs.arn]
  }
  statement {
    sid       = "Email"
    actions   = ["ses:SendEmail"]
    resources = [aws_sesv2_email_identity.domain_or_address.arn, aws_sesv2_configuration_set.main.arn]
  }
  statement {
    sid       = "Sms"
    actions   = ["sns:Publish"]
    resources = ["*"] # direct SMS has no resource ARN; topics are denied below
  }
  statement {
    sid       = "NoTopicPublish"
    effect    = "Deny"
    actions   = ["sns:Publish"]
    resources = ["arn:${data.aws_partition.p.partition}:sns:*:*:*"]
  }
  statement {
    sid       = "Anika"
    actions   = ["lambda:InvokeFunctionUrl"]
    resources = [aws_lambda_function.llm.arn, "${aws_lambda_function.llm.arn}:*"]
  }
}

resource "aws_iam_role_policy" "api" {
  name   = "app"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.app.json
}

resource "aws_iam_role_policy" "jobs" {
  name   = "app"
  role   = aws_iam_role.jobs.id
  policy = data.aws_iam_policy_document.app.json
}

resource "aws_iam_role_policy" "migrate" {
  name = "migrate"
  role = aws_iam_role.migrate.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.fn["migrate"].arn}:*" },
      { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = concat(local.app_secrets, [aws_rds_cluster.main.master_user_secret[0].secret_arn]) },
      { Effect = "Allow", Action = "kms:Decrypt", Resource = aws_kms_key.data.arn },
    ]
  })
}

resource "aws_iam_role_policy" "llm" {
  name = "llm"
  role = aws_iam_role.llm.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.fn["llm"].arn}:*" },
      { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = local.app_secrets },
      { Effect = "Allow", Action = "kms:Decrypt", Resource = aws_kms_key.data.arn },
    ]
  })
}

# ── functions ───────────────────────────────────────────────────────────────
locals {
  common_env = {
    ENVIRONMENT        = var.environment
    LUMIO_SECRETS_ARNS = join(",", local.app_secrets)
    LOG_LEVEL          = "INFO"
  }
  api_env = merge(local.common_env, {
    DATABASE_URL          = "postgresql+asyncpg://lumio_app@${aws_rds_cluster.main.endpoint}:5432/lumio?ssl=require"
    DATABASE_IAM_AUTH     = "true"
    STORAGE_BACKEND       = "s3"
    S3_BUCKET             = aws_s3_bucket.documents.id
    JOBS_QUEUE_URL        = aws_sqs_queue.jobs.url
    CLIENT_IP_HEADER      = "x-lumio-client-ip"
    STAFF_ALLOWED_CIDRS   = join(",", var.staff_allowed_cidrs)
    LLM_SERVICE_URL       = trimsuffix(aws_lambda_function_url.llm.function_url, "/")
    LLM_SERVICE_SIGV4     = "true"
    NOTIFY_PROVIDER       = "aws"
    SES_FROM_ADDRESS      = local.ses_from
    SES_CONFIGURATION_SET = aws_sesv2_configuration_set.main.configuration_set_name
  }, var.app_settings)
  vpc_config = {
    subnet_ids         = aws_subnet.private[*].id
    security_group_ids = [aws_security_group.lambda.id]
  }
}

resource "aws_lambda_function" "api" {
  # The role needs its permissions before Lambda checks them (VPC interfaces, tracing).
  depends_on                     = [aws_iam_role_policy_attachment.vpc, aws_iam_role_policy_attachment.xray, aws_iam_role_policy.api]
  function_name                  = "${local.name}-api"
  role                           = aws_iam_role.api.arn
  package_type                   = "Image"
  image_uri                      = var.images.api
  architectures                  = ["arm64"]
  memory_size                    = 1536
  timeout                        = 29 # API Gateway answers 503 at 30 s
  reserved_concurrent_executions = var.api_reserved_concurrency
  publish                        = true
  kms_key_arn                    = aws_kms_key.data.arn
  environment { variables = local.api_env }
  vpc_config {
    subnet_ids         = local.vpc_config.subnet_ids
    security_group_ids = local.vpc_config.security_group_ids
  }
  tracing_config { mode = "Active" }
  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.fn["api"].name
  }
  lifecycle { ignore_changes = [image_uri] } # scripts/deploy.sh ships code; Terraform owns the configuration
  tags = local.tags
}

resource "aws_lambda_function" "worker" {
  # The role needs its permissions before Lambda checks them (VPC interfaces, tracing).
  depends_on    = [aws_iam_role_policy_attachment.vpc, aws_iam_role_policy_attachment.xray, aws_iam_role_policy.jobs]
  function_name = "${local.name}-worker"
  role          = aws_iam_role.jobs.arn
  package_type  = "Image"
  image_uri     = var.images.jobs
  image_config { command = ["app.lambda_handlers.worker"] }
  architectures                  = ["arm64"]
  memory_size                    = 1024
  timeout                        = 900
  reserved_concurrent_executions = 2
  publish                        = true
  kms_key_arn                    = aws_kms_key.data.arn
  environment { variables = merge(local.api_env, { EXTRACT_INLINE = "true" }) }
  vpc_config {
    subnet_ids         = local.vpc_config.subnet_ids
    security_group_ids = local.vpc_config.security_group_ids
  }
  tracing_config { mode = "Active" }
  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.fn["worker"].name
  }
  lifecycle { ignore_changes = [image_uri] }
  tags = local.tags
}

resource "aws_lambda_function" "migrate" {
  # The role needs its permissions before Lambda checks them (VPC interfaces, tracing).
  depends_on    = [aws_iam_role_policy_attachment.vpc, aws_iam_role_policy_attachment.xray, aws_iam_role_policy.migrate]
  function_name = "${local.name}-migrate"
  role          = aws_iam_role.migrate.arn
  package_type  = "Image"
  image_uri     = var.images.jobs
  image_config { command = ["app.lambda_handlers.migrate"] }
  architectures                  = ["arm64"]
  memory_size                    = 1024
  timeout                        = 600
  reserved_concurrent_executions = 1
  publish                        = true
  kms_key_arn                    = aws_kms_key.data.arn
  environment {
    variables = merge(local.api_env, { DATABASE_ADMIN_SECRET_ARN = aws_rds_cluster.main.master_user_secret[0].secret_arn })
  }
  vpc_config {
    subnet_ids         = local.vpc_config.subnet_ids
    security_group_ids = local.vpc_config.security_group_ids
  }
  tracing_config { mode = "Active" }
  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.fn["migrate"].name
  }
  lifecycle { ignore_changes = [image_uri] }
  tags = local.tags
}

resource "aws_lambda_function" "llm" {
  # The role needs its permissions before Lambda checks them (VPC interfaces, tracing).
  depends_on                     = [aws_iam_role_policy_attachment.vpc, aws_iam_role_policy_attachment.xray, aws_iam_role_policy.llm]
  function_name                  = "${local.name}-llm"
  role                           = aws_iam_role.llm.arn
  package_type                   = "Image"
  image_uri                      = var.images.llm
  architectures                  = ["arm64"]
  memory_size                    = 1024
  timeout                        = 70 # the API waits 60 s for an extraction
  reserved_concurrent_executions = 20
  publish                        = true
  kms_key_arn                    = aws_kms_key.data.arn
  environment {
    variables = merge(local.common_env, { LLM_PROVIDER = "anthropic", LLM_MODEL = lookup(var.app_settings, "LLM_MODEL", "claude-sonnet-5-5"),
    LLM_EXPLAIN_MODEL = lookup(var.app_settings, "LLM_EXPLAIN_MODEL", "claude-haiku-5-5") })
  }
  vpc_config {
    subnet_ids         = local.vpc_config.subnet_ids
    security_group_ids = local.vpc_config.security_group_ids
  }
  tracing_config { mode = "Active" }
  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.fn["llm"].name
  }
  lifecycle { ignore_changes = [image_uri] }
  tags = local.tags
}

# "live" aliases: API Gateway, SQS and the schedule call the alias; deploy.sh moves it after checks, and
# rolls back by moving it back.
resource "aws_lambda_alias" "api" {
  name             = "live"
  function_name    = aws_lambda_function.api.function_name
  function_version = aws_lambda_function.api.version
  lifecycle { ignore_changes = [function_version] }
}

resource "aws_lambda_alias" "worker" {
  name             = "live"
  function_name    = aws_lambda_function.worker.function_name
  function_version = aws_lambda_function.worker.version
  lifecycle { ignore_changes = [function_version] }
}

resource "aws_lambda_alias" "llm" {
  name             = "live"
  function_name    = aws_lambda_function.llm.function_name
  function_version = aws_lambda_function.llm.version
  lifecycle { ignore_changes = [function_version] }
}

# Anika: a function URL that only signed requests from the API's or worker's role can call.
resource "aws_lambda_function_url" "llm" {
  function_name      = aws_lambda_function.llm.function_name
  qualifier          = aws_lambda_alias.llm.name
  authorization_type = "AWS_IAM"
}

resource "aws_lambda_permission" "llm_url" {
  for_each               = { api = aws_iam_role.api.arn, jobs = aws_iam_role.jobs.arn }
  statement_id           = "url-${each.key}"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.llm.function_name
  qualifier              = aws_lambda_alias.llm.name
  principal              = each.value
  function_url_auth_type = "AWS_IAM"
}

# ── job queue ───────────────────────────────────────────────────────────────
resource "aws_sqs_queue" "jobs_dlq" {
  name                      = "${local.name}-jobs-dlq"
  kms_master_key_id         = aws_kms_key.data.arn
  message_retention_seconds = 1209600
  tags                      = local.tags
}

resource "aws_sqs_queue" "jobs" {
  name                       = "${local.name}-jobs"
  kms_master_key_id          = aws_kms_key.data.arn
  visibility_timeout_seconds = 960 # longer than the worker's timeout
  message_retention_seconds  = 86400
  redrive_policy             = jsonencode({ deadLetterTargetArn = aws_sqs_queue.jobs_dlq.arn, maxReceiveCount = 3 })
  tags                       = local.tags
}

resource "aws_sqs_queue_policy" "jobs" {
  queue_url = aws_sqs_queue.jobs.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Sid = "TlsOnly", Effect = "Deny", Principal = "*", Action = "sqs:*", Resource = aws_sqs_queue.jobs.arn,
    Condition = { Bool = { "aws:SecureTransport" = "false" } } }]
  })
}

resource "aws_lambda_event_source_mapping" "jobs" {
  depends_on                         = [aws_iam_role_policy.jobs]
  event_source_arn                   = aws_sqs_queue.jobs.arn
  function_name                      = aws_lambda_alias.worker.arn
  batch_size                         = 10
  maximum_batching_window_in_seconds = 1
  function_response_types            = ["ReportBatchItemFailures"]
  scaling_config { maximum_concurrency = 2 }
}

# Retries and backoff: the worker also runs every two minutes.
resource "aws_iam_role" "scheduler" {
  name = "${local.name}-scheduler"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "scheduler.amazonaws.com" }, Action = "sts:AssumeRole",
    Condition = { StringEquals = { "aws:SourceAccount" = local.account } } }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_alias.worker.arn },
      { Effect = "Allow", Action = "kms:Decrypt", Resource = aws_kms_key.data.arn },
    ]
  })
}

resource "aws_scheduler_schedule" "worker" {
  name                = "${local.name}-worker"
  kms_key_arn         = aws_kms_key.data.arn
  schedule_expression = "rate(2 minutes)"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_alias.worker.arn
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ source = "schedule" })
    retry_policy { maximum_retry_attempts = 0 }
  }
}
