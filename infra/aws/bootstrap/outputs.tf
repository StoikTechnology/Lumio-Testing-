output "state_bucket" {
  value = aws_s3_bucket.state.id
}

output "state_kms_key_arn" {
  value = aws_kms_key.state.arn
}

output "ecr_repositories" {
  value = { for k, r in aws_ecr_repository.lambda : k => r.repository_url }
}

output "deploy_role_arns" {
  description = "The roles deploy.yml assumes (it builds the ARN from the AWS_ACCOUNT_ID environment variable)"
  value       = { for k, r in aws_iam_role.deploy : k => r.arn }
}
