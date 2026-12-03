# Data: KMS keys, Aurora PostgreSQL Serverless v2, ElastiCache Serverless (Valkey), the documents bucket.

# ── keys ───────────────────────────────────────────────────────────────────
resource "aws_kms_key" "data" {
  description             = "${local.name}: database, cache, documents, secrets, queues"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  tags                    = local.tags
}

resource "aws_kms_alias" "data" {
  name          = "alias/${local.name}-data"
  target_key_id = aws_kms_key.data.key_id
}

resource "aws_kms_key" "logs" {
  description         = "${local.name}: CloudWatch logs"
  enable_key_rotation = true
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Account", Effect = "Allow", Principal = { AWS = "arn:${data.aws_partition.p.partition}:iam::${local.account}:root" }, Action = "kms:*", Resource = "*" },
      { Sid    = "Logs", Effect = "Allow", Principal = { Service = "logs.${var.region}.amazonaws.com" },
        Action = ["kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:Describe*"], Resource = "*",
      Condition = { ArnLike = { "kms:EncryptionContext:aws:logs:arn" = "arn:${data.aws_partition.p.partition}:logs:${var.region}:${local.account}:log-group:*" } } },
    ]
  })
  tags = local.tags
}

# ── Aurora PostgreSQL 16, Serverless v2 ─────────────────────────────────────────
resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = aws_subnet.private[*].id
  tags       = local.tags
}

resource "aws_rds_cluster_parameter_group" "main" {
  name   = local.name
  family = "aurora-postgresql16"
  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }
  parameter {
    name  = "log_connections"
    value = "1"
  }
  parameter {
    name  = "idle_in_transaction_session_timeout"
    value = "60000"
  }
  tags = local.tags
}

resource "aws_rds_cluster" "main" {
  cluster_identifier                  = local.name
  engine                              = "aurora-postgresql"
  engine_mode                         = "provisioned"
  engine_version                      = "16.8"
  database_name                       = "lumio"
  master_username                     = "lumio_admin"
  manage_master_user_password         = true # RDS keeps it in Secrets Manager and rotates it; only the migrate function reads it
  master_user_secret_kms_key_id       = aws_kms_key.data.arn
  iam_database_authentication_enabled = true # the API signs in as lumio_app with IAM tokens
  db_subnet_group_name                = aws_db_subnet_group.main.name
  vpc_security_group_ids              = [aws_security_group.db.id]
  db_cluster_parameter_group_name     = aws_rds_cluster_parameter_group.main.name
  storage_encrypted                   = true
  kms_key_id                          = aws_kms_key.data.arn
  backup_retention_period             = local.prod ? 35 : 7
  preferred_backup_window             = "16:00-17:00" # 2 to 3 am Brisbane
  copy_tags_to_snapshot               = true
  deletion_protection                 = local.prod
  skip_final_snapshot                 = !local.prod
  final_snapshot_identifier           = local.prod ? "${local.name}-final" : null
  enabled_cloudwatch_logs_exports     = ["postgresql"]
  serverlessv2_scaling_configuration {
    min_capacity             = var.aurora_min_acu
    max_capacity             = var.aurora_max_acu
    seconds_until_auto_pause = var.aurora_min_acu == 0 ? 900 : null
  }
  tags = local.tags
}

resource "aws_rds_cluster_instance" "main" {
  count                                 = local.prod ? 2 : 1 # production: a reader in another zone takes over on failure
  identifier                            = "${local.name}-${count.index}"
  cluster_identifier                    = aws_rds_cluster.main.id
  instance_class                        = "db.serverless"
  engine                                = aws_rds_cluster.main.engine
  engine_version                        = aws_rds_cluster.main.engine_version
  db_subnet_group_name                  = aws_db_subnet_group.main.name
  performance_insights_enabled          = true
  performance_insights_kms_key_id       = aws_kms_key.data.arn
  performance_insights_retention_period = 7
  auto_minor_version_upgrade            = true
  publicly_accessible                   = false
  tags                                  = local.tags
}

# ── cache: ElastiCache Serverless (Valkey), TLS and a password user ───────────────────
resource "random_password" "cache" {
  length  = 48
  special = false
}

resource "aws_elasticache_user" "app" {
  user_id       = "${local.name}-app"
  user_name     = "lumio"
  engine        = "valkey"
  access_string = "on ~* +@all -@dangerous"
  authentication_mode {
    type      = "password"
    passwords = [random_password.cache.result]
  }
  tags = local.tags
}

resource "aws_elasticache_user" "default_off" {
  user_id       = "${local.name}-default"
  user_name     = "default"
  engine        = "valkey"
  access_string = "off -@all"
  authentication_mode { type = "no-password-required" }
  tags = local.tags
}

resource "aws_elasticache_user_group" "app" {
  user_group_id = "${local.name}-app"
  engine        = "valkey"
  user_ids      = [aws_elasticache_user.default_off.user_id, aws_elasticache_user.app.user_id]
  tags          = local.tags
}

resource "aws_elasticache_serverless_cache" "main" {
  name                     = local.name
  engine                   = "valkey"
  major_engine_version     = "8"
  kms_key_id               = aws_kms_key.data.arn
  security_group_ids       = [aws_security_group.cache.id]
  subnet_ids               = aws_subnet.private[*].id
  user_group_id            = aws_elasticache_user_group.app.user_group_id
  snapshot_retention_limit = 1
  cache_usage_limits {
    data_storage {
      maximum = local.prod ? 5 : 1
      unit    = "GB"
    }
    ecpu_per_second { maximum = local.prod ? 10000 : 2000 }
  }
  tags = local.tags
}

# ── documents ─────────────────────────────────────────────────────────────────
resource "aws_s3_bucket" "logs" {
  bucket = "${local.name}-access-logs-${local.account}"
  tags   = local.tags
}

resource "aws_s3_bucket_ownership_controls" "logs" {
  bucket = aws_s3_bucket.logs.id
  rule { object_ownership = "BucketOwnerPreferred" } # CloudFront standard logs need ACLs
}

resource "aws_s3_bucket_public_access_block" "logs" {
  bucket                  = aws_s3_bucket.logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "logs" {
  bucket = aws_s3_bucket.logs.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" } # CloudFront and S3 log delivery don't support KMS
  }
}

# S3 server access logs (documents and site buckets) are written by the logging service, which needs a policy;
# CloudFront standard logs use the bucket ACL instead (ownership above).
resource "aws_s3_bucket_policy" "logs" {
  bucket = aws_s3_bucket.logs.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid      = "S3ServerAccessLogs", Effect = "Allow", Principal = { Service = "logging.s3.amazonaws.com" }, Action = "s3:PutObject",
        Resource = "${aws_s3_bucket.logs.arn}/*",
      Condition = { StringEquals = { "aws:SourceAccount" = local.account } } },
      { Sid = "TlsOnly", Effect = "Deny", Principal = "*", Action = "s3:*", Resource = [aws_s3_bucket.logs.arn, "${aws_s3_bucket.logs.arn}/*"],
      Condition = { Bool = { "aws:SecureTransport" = "false" } } },
    ]
  })
  depends_on = [aws_s3_bucket_public_access_block.logs]
}

resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  bucket = aws_s3_bucket.logs.id
  rule {
    id     = "expire"
    status = "Enabled"
    filter {}
    expiration { days = 400 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

resource "aws_s3_bucket" "documents" {
  bucket = "${local.name}-documents-${local.account}"
  tags   = local.tags
}

resource "aws_s3_bucket_ownership_controls" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_public_access_block" "documents" {
  bucket                  = aws_s3_bucket.documents.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "documents" {
  bucket = aws_s3_bucket.documents.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.data.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_logging" "documents" {
  bucket        = aws_s3_bucket.documents.id
  target_bucket = aws_s3_bucket.logs.id
  target_prefix = "documents/"
}

resource "aws_s3_bucket_lifecycle_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule {
    id     = "unfinished-uploads"
    status = "Enabled"
    filter { prefix = "incoming/" }
    expiration { days = 1 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
  rule {
    id     = "old-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 90 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

# Browsers upload straight to the bucket (presigned POST, incoming/ only), from the journey's origin only.
resource "aws_s3_bucket_cors_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = [local.origin.apply]
    allowed_headers = ["*"]
    max_age_seconds = 600
  }
}

resource "aws_s3_bucket_policy" "documents" {
  bucket = aws_s3_bucket.documents.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "TlsOnly", Effect = "Deny", Principal = "*", Action = "s3:*", Resource = [aws_s3_bucket.documents.arn, "${aws_s3_bucket.documents.arn}/*"],
      Condition = { Bool = { "aws:SecureTransport" = "false" } } },
      { Sid = "KmsOnly", Effect = "Deny", Principal = "*", Action = "s3:PutObject", Resource = "${aws_s3_bucket.documents.arn}/*",
      Condition = { StringNotEquals = { "s3:x-amz-server-side-encryption" = "aws:kms" } } },
      # Only this environment's API and worker roles may read or write (the deploy role and console users can't).
      { Sid      = "AppRolesOnly", Effect = "Deny", Principal = "*", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        Resource = "${aws_s3_bucket.documents.arn}/*",
      Condition = { ArnNotLike = { "aws:PrincipalArn" = [aws_iam_role.api.arn, aws_iam_role.jobs.arn] } } },
    ]
  })
}
