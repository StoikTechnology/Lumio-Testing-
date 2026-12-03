# Staff sign-in: a Cognito user pool for the Aion workspace. Accounts are created by an administrator
# only (no self sign-up), MFA (authenticator app) is required, and groups map to roles.

resource "aws_cognito_user_pool" "staff" {
  name                     = "${local.name}-staff"
  deletion_protection      = local.prod ? "ACTIVE" : "INACTIVE"
  mfa_configuration        = "ON"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  software_token_mfa_configuration { enabled = true }

  admin_create_user_config { allow_admin_create_user_only = true }

  password_policy {
    minimum_length                   = 14
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = true
    temporary_password_validity_days = 3
    password_history_size            = 12
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  user_attribute_update_settings { attributes_require_verification_before_update = ["email"] }
  tags = local.tags
}

resource "aws_cognito_user_pool_domain" "staff" {
  domain       = "${local.name}-staff-${substr(local.account, -6, 6)}"
  user_pool_id = aws_cognito_user_pool.staff.id
}

resource "aws_cognito_user_group" "roles" {
  for_each     = { broker = 3, manager = 2, admin = 1 }
  name         = "lumio-${each.key}"
  user_pool_id = aws_cognito_user_pool.staff.id
  precedence   = each.value
  description  = "Aion workspace: ${each.key}"
}

# The staff site: a public client (no secret in the browser) using the authorization code flow with PKCE.
resource "aws_cognito_user_pool_client" "staff" {
  name                                 = "${local.name}-staff-web"
  user_pool_id                         = aws_cognito_user_pool.staff.id
  generate_secret                      = false
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  supported_identity_providers         = ["COGNITO"]
  callback_urls                        = ["${local.origin.staff}/"] # lumio-staff-signin.js swaps the code on the home page
  logout_urls                          = ["${local.origin.staff}/"]
  explicit_auth_flows                  = ["ALLOW_REFRESH_TOKEN_AUTH", "ALLOW_USER_SRP_AUTH"]
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  id_token_validity                    = 60
  access_token_validity                = 60
  refresh_token_validity               = 12
  token_validity_units {
    id_token      = "minutes"
    access_token  = "minutes"
    refresh_token = "hours"
  }
}
