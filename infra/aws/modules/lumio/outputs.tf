output "urls" {
  value = local.origin
}

output "dns_records_to_add" {
  description = "When route53_zone_id is blank: point these names at these CloudFront domains (CNAME), and validate the certificate"
  value = local.custom && var.route53_zone_id == "" ? {
    apply = aws_cloudfront_distribution.web["apply"].domain_name
    my    = aws_cloudfront_distribution.web["my"].domain_name
    staff = aws_cloudfront_distribution.web["staff"].domain_name
    api   = aws_cloudfront_distribution.api.domain_name
    certificate_validation = [for o in aws_acm_certificate.edge[0].domain_validation_options : {
      name = o.resource_record_name, type = o.resource_record_type, value = o.resource_record_value
    }]
  } : null
}

output "operator_secret_arn" {
  value = aws_secretsmanager_secret.operator.arn
}

output "staff_user_pool_id" {
  value = aws_cognito_user_pool.staff.id
}

output "functions" {
  value = {
    api     = aws_lambda_function.api.function_name
    worker  = aws_lambda_function.worker.function_name
    migrate = aws_lambda_function.migrate.function_name
    llm     = aws_lambda_function.llm.function_name
  }
}
