variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "staging or production"
  }
}

variable "region" {
  type    = string
  default = "ap-southeast-2"
}

# ── names on the web ──────────────────────────────────────────────────────────
variable "domain" {
  type        = string
  default     = ""
  description = "e.g. lumio.finance (staging: staging.lumio.finance). Blank: CloudFront's own *.cloudfront.net names, no custom certificates."
}

variable "route53_zone_id" {
  type        = string
  default     = ""
  description = "Hosted zone for var.domain: DNS records, certificate validation and SES DKIM are created there. Blank: add them yourself (see outputs)."
}

variable "hostnames" {
  type    = object({ apply = string, my = string, staff = string, api = string })
  default = { apply = "apply", my = "my", staff = "staff", api = "api" }
}

# ── who may reach what ───────────────────────────────────────────────────────
variable "staff_allowed_cidrs" {
  type        = list(string)
  default     = []
  description = "Office and VPN addresses. When set, the staff site and /v1/staff/* answer only these (WAF)."
}

variable "alarm_email" {
  type        = string
  description = "Where alarms go (confirm the SNS subscription email)"
}

# ── capacity ─────────────────────────────────────────────────────────────────
variable "aurora_min_acu" {
  type        = number
  default     = 0.5
  description = "0 lets staging pause when idle (resumes in ~15 s); production keeps at least 0.5"
}

variable "aurora_max_acu" {
  type    = number
  default = 4
}

variable "api_reserved_concurrency" {
  type        = number
  default     = 50
  description = "Caps database connections from the API (each Lambda instance opens at most 4)"
}

variable "nat_gateways" {
  type        = number
  default     = 1
  description = "1 (staging) or one per availability zone (production)"
}

variable "log_retention_days" {
  type    = number
  default = 90
}

# ── images (the first apply needs them; later deploys update code with scripts/deploy.sh) ──
variable "images" {
  type        = object({ api = string, jobs = string, llm = string })
  description = "Image URIs by digest (…@sha256:…) from the bootstrap ECR repositories"
}

# ── app settings that aren't secret ─────────────────────────────────────────────
variable "app_settings" {
  type        = map(string)
  default     = {}
  description = "Extra non-secret environment for the API (e.g. BUREAU_PROVIDER, IDENTITY_PROVIDER, LLM_MODEL). Secrets go in the operator secret."
}

variable "ses_from_local_part" {
  type    = string
  default = "hello"
}
