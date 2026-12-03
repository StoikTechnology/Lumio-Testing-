variable "region" {
  type    = string
  default = "ap-southeast-2"
}

variable "github_repository" {
  type        = string
  description = "owner/name of the private GitHub repository that deploys Lumio, e.g. StoikTechnology/lumio-platform"
  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "Use owner/name."
  }
}

variable "sms_sender_id" {
  type        = string
  default     = "LumioFin"
  description = "Alphanumeric sender ID (register it with the ACMA sender ID register before go live)"
}

variable "sms_monthly_spend_limit_usd" {
  type    = string
  default = "50"
}
