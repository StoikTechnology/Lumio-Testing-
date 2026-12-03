# Lumio production. Apply: terraform init -backend-config=backend.hcl && terraform apply -var-file=production.tfvars
terraform {
  required_version = ">= 1.10"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # bucket comes from backend.hcl (lumio-terraform-<account id>, created by infra/aws/bootstrap)
  backend "s3" {
    key          = "production/terraform.tfstate"
    region       = "ap-southeast-2"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = "ap-southeast-2"
  default_tags { tags = { Project = "lumio", Environment = "production", ManagedBy = "terraform" } }
}

provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags { tags = { Project = "lumio", Environment = "production", ManagedBy = "terraform" } }
}

module "lumio" {
  source    = "../../modules/lumio"
  providers = { aws = aws, aws.us_east_1 = aws.us_east_1 }

  environment              = "production"
  domain                   = var.domain
  route53_zone_id          = var.route53_zone_id
  staff_allowed_cidrs      = var.staff_allowed_cidrs
  alarm_email              = var.alarm_email
  images                   = var.images
  app_settings             = var.app_settings
  aurora_min_acu           = var.aurora_min_acu
  aurora_max_acu           = var.aurora_max_acu
  nat_gateways             = var.nat_gateways
  api_reserved_concurrency = var.api_reserved_concurrency
  log_retention_days       = var.log_retention_days
}

variable "domain" {
  type    = string
  default = ""
}

variable "route53_zone_id" {
  type    = string
  default = ""
}

variable "staff_allowed_cidrs" {
  type    = list(string)
  default = []
}

variable "alarm_email" { type = string }

variable "images" {
  type = object({ api = string, jobs = string, llm = string })
}

variable "app_settings" {
  type    = map(string)
  default = {}
}

variable "aurora_min_acu" { type = number }
variable "aurora_max_acu" { type = number }
variable "nat_gateways" { type = number }
variable "api_reserved_concurrency" { type = number }
variable "log_retention_days" { type = number }

output "urls" { value = module.lumio.urls }
output "dns_records_to_add" { value = module.lumio.dns_records_to_add }
output "operator_secret_arn" { value = module.lumio.operator_secret_arn }
output "staff_user_pool_id" { value = module.lumio.staff_user_pool_id }
output "functions" { value = module.lumio.functions }
