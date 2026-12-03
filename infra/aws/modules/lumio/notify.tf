# Email (SES, from the domain with DKIM and a MAIL FROM subdomain) and bounce and complaint events.
# SMS uses SNS directly (account settings in infra/aws/bootstrap).

locals {
  ses_identity = local.custom ? var.domain : var.alarm_email # no domain: a single verified address (staging only)
  ses_from     = local.custom ? "${var.ses_from_local_part}@${var.domain}" : var.alarm_email
}

resource "aws_sesv2_email_identity" "domain_or_address" {
  email_identity         = local.ses_identity
  configuration_set_name = aws_sesv2_configuration_set.main.configuration_set_name
  tags                   = local.tags
}

resource "aws_sesv2_email_identity_mail_from_attributes" "main" {
  count                  = local.custom ? 1 : 0
  email_identity         = aws_sesv2_email_identity.domain_or_address.email_identity
  mail_from_domain       = "mail.${var.domain}"
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

locals {
  # SES's three Easy DKIM tokens (known once the identity exists; the mocked plan test has none).
  dkim_tokens = try(aws_sesv2_email_identity.domain_or_address.dkim_signing_attributes[0].tokens, [])
}

resource "aws_route53_record" "dkim" {
  count   = local.custom && var.route53_zone_id != "" ? 3 : 0
  zone_id = var.route53_zone_id
  name    = "${try(local.dkim_tokens[count.index], "pending")}._domainkey.${var.domain}"
  type    = "CNAME"
  ttl     = 1800
  records = ["${try(local.dkim_tokens[count.index], "pending")}.dkim.amazonses.com"]
}

resource "aws_route53_record" "mail_from_mx" {
  count   = local.custom && var.route53_zone_id != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "mail.${var.domain}"
  type    = "MX"
  ttl     = 1800
  records = ["10 feedback-smtp.${var.region}.amazonses.com"]
}

resource "aws_route53_record" "mail_from_spf" {
  count   = local.custom && var.route53_zone_id != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "mail.${var.domain}"
  type    = "TXT"
  ttl     = 1800
  records = ["v=spf1 include:amazonses.com -all"]
}

resource "aws_sesv2_configuration_set" "main" {
  configuration_set_name = local.name
  delivery_options { tls_policy = "REQUIRE" }
  reputation_options { reputation_metrics_enabled = true }
  sending_options { sending_enabled = true }
  suppression_options { suppressed_reasons = ["BOUNCE", "COMPLAINT"] }
  tags = local.tags
}

resource "aws_sesv2_configuration_set_event_destination" "events" {
  configuration_set_name = aws_sesv2_configuration_set.main.configuration_set_name
  event_destination_name = "bounces-and-complaints"
  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT", "REJECT"]
    sns_destination { topic_arn = aws_sns_topic.alarms.arn }
  }
}
