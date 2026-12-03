# Deploying Lumio on AWS

How Lumio runs on AWS, how it's secured, and how to take it live. Everything is code: Terraform (or OpenTofu) in
`infra/aws`, scripts in `infra/aws/scripts`, workflows in `.github/workflows`.

**Status:** the code, infrastructure and pipelines are complete and checked offline (2,707 API tests, 428 LLM
tests, `terraform validate` and mocked plan tests, Checkov with 0 failures, shellcheck, a browser test of the live
journey, dashboard and staff sign in against a local API), and an independent security review's findings are
fixed. It has **not yet been applied to a real AWS account**.
Expect to fix small things on the first staging apply; that's what staging is for.

## 1. What runs where

```
                 apply.<domain>   my.<domain>   staff.<domain>             api.<domain>
                   journey        dashboard     journey + console          │
                      │               │               │                    │
          CloudFront + WAF (static sites, S3 origin with OAC)   CloudFront + WAF (managed rules, rate limits,
                      │                                         staff paths office/VPN only, X-Lumio-Origin)
               S3 (private)                                                │
                                                                API Gateway HTTP API (throttled)
                                                                           │
   ┌──────────────────────────────── private subnets (no inbound) ────────────────────────────────┐
   │  Lambda api (FastAPI)  ──SigV4──▶  Lambda llm (Anika, function URL, IAM auth)  ──▶ Anthropic │
   │       │  SQS wake ──▶ Lambda worker (also every 2 min, EventBridge Scheduler)                 │
   │       ├── Aurora PostgreSQL 16 Serverless v2 (IAM auth, KMS, TLS, backups, deletion protection)
   │       ├── ElastiCache Valkey 8 Serverless (TLS, password user)                                 │
   │       └── S3 documents (KMS, presigned uploads straight from the browser, no public access)    │
   │  Lambda migrate (runs Alembic as the RDS-managed admin, then grants the app role)              │
   └─────── NAT for outbound HTTPS only · VPC endpoints for S3, Secrets Manager, SQS, KMS, STS ─────┘
   Cognito (staff, MFA required) · SES (email) · SNS (SMS) · Secrets Manager · KMS · CloudWatch alarms
   Account: CloudTrail (all regions, validated), GuardDuty, Security Hub (AWS Foundational), Access Analyzer
```

Region: Sydney (`ap-southeast-2`); WAF for CloudFront and its certificate live in `us-east-1`, as AWS requires.

## 2. Security controls (what to tell an auditor)

| Area | Control |
|---|---|
| Network | Lambdas, database and cache in private subnets; security groups allow only Lambda → Aurora (5432) and Lambda → Valkey (6379). Rejected flows logged. |
| Edge | WAF on every distribution: AWS managed common and known bad inputs rules, per IP rate limits, staff site and `/v1/staff/*` limited to `staff_allowed_cidrs` (paths decoded and normalised before matching; the API checks the same networks again). HTTPS only, TLS 1.2+. Portal credentials and tokens are redacted from WAF logs. |
| Origin lock | API Gateway is only reachable usefully through CloudFront: CloudFront adds a secret `X-Lumio-Origin` header and the API answers 403 to anything without it. The client IP the API rate limits on comes from CloudFront (`x-lumio-client-ip`), never from the caller. |
| Identity | Customers: one time codes (five guesses an hour per account, counted atomically whatever the caller's address; six codes an hour), sessions stored as hashes only. Staff: Cognito with MFA, admin-created users only, groups `lumio-broker`, `lumio-manager`, `lumio-admin`; the API verifies the ID token's signature, issuer, audience, expiry and group on every call. |
| Data | Personal data sealed with AES-256-GCM (`DATA_KEYS`) before it reaches Postgres; Aurora, S3, SQS, logs, secrets and Lambda environment all encrypted with customer managed KMS keys (rotation on). Searchable fields are HMAC hashes (`LOOKUP_KEY`). |
| Secrets | Secrets Manager only. Generated values (cache password, origin secret, Anika token) by Terraform; keys a person owns (`DATA_KEYS`, `LOOKUP_KEY`, provider keys) by `init-secrets.sh` from an admin's machine, never in Terraform state, GitHub or logs. The database uses IAM auth tokens, so the API has no database password at all. |
| Least privilege | One IAM role per function with only the actions and resources it uses. Deploy roles per environment, trusted only for jobs in that GitHub environment (OIDC, no stored AWS keys), and only for code, alias, site and invalidation updates: they can't change infrastructure or read secrets. |
| Supply chain | Actions pinned to commit SHAs; Dependabot for actions, Python, npm, Docker and Terraform; CodeQL; `pip-audit`; ECR scan on push blocks a deploy with critical findings; immutable image tags; production runs the exact image digests staging ran. |
| Browser | Strict Content Security Policy (no inline scripts, no `eval`), HSTS with preload, `X-Frame-Options: DENY` via `frame-ancestors 'none'`, nosniff, referrer policy. Tokens are kept in `sessionStorage` (one tab), never cookies or `localStorage`. |
| Start up checks | In staging and production the API refuses to start with an unsafe setting (missing or weak keys, non TLS database or cache, http origins, simulated providers in production, …), so a bad deploy fails the pre-switch check instead of serving traffic. |
| Detection | CloudTrail, GuardDuty, Security Hub, Access Analyzer; alarms for function errors and throttles, API 5xx and latency, dead letter queue, job failures, database capacity and WAF blocks, to `alarm_email`. |

## 3. Before you start

- An AWS account for Lumio (best: a dedicated account per environment under AWS Organizations; one account works).
- **Lambda concurrency quota:** the stacks reserve concurrency (staging about 73, production about 123) and AWS keeps
  100 unreserved, so ask for at least 1,000 concurrent executions in Service Quotas first (new accounts often start
  far lower, and the apply fails without it).
- A **private** GitHub repository holding this code. Branch protection on `main` (pull requests, CI must pass).
- Terraform ≥ 1.10 or OpenTofu ≥ 1.10, AWS CLI v2, `jq`, `openssl`, Docker (only if you build images by hand).
- The domain in Route 53 (recommended: records, certificates and email DNS are then created for you).
- Licensee details for the customer pages: name, ABN, ACL number, credit guide URL, privacy URL.
- Provider accounts: Anthropic API key, ABR GUID, OrigoID (API key and webhook secret), and for production the
  bureau and bank data providers you've contracted.

## 4. First deploy

### 4.1 Account baseline (once per account, as an admin)

```bash
cd infra/aws/bootstrap
terraform init
terraform apply -var github_repository=YourOrg/lumio-platform
```

This creates the Terraform state bucket, the ECR repositories, GitHub OIDC with the two deploy roles, and the account
security services. Then move its own state into the bucket (uncomment the backend block in `main.tf`,
`terraform init -migrate-state`).

### 4.2 GitHub settings

1. **Environments:** create `staging` and `production`. On `production`: required reviewers, and deployment
   branches limited to `main`.
2. **Environment variables** (Settings → Environments → each one → Variables, not secrets: none of these are secret):
   `AWS_ACCOUNT_ID`, `LICENSEE_NAME`, `LICENSEE_ABN`, `ACL_NUMBER`, `CREDIT_GUIDE_URL`, `PRIVACY_URL`, and optionally
   `GOOGLE_MAPS_BROWSER_KEY` (a browser key restricted in Google Cloud to the apply and staff hostnames and to the
   Places API).
3. **Security:** turn on secret scanning with push protection, Dependabot alerts, and code scanning (CodeQL runs
   from `.github/workflows/codeql.yml`).

### 4.3 First images

Actions → **Deploy** → Run workflow → tick **Only build and push the images**. The run summary lists the three image
URIs by digest.

### 4.4 Staging stack

```bash
cd infra/aws/envs/staging
cp backend.hcl.example backend.hcl          # your account id
cp staging.tfvars.example staging.tfvars    # domain, zone, office IPs, alarm email, the image digests from 4.3
terraform init -backend-config=backend.hcl
terraform apply -var-file=staging.tfvars
```

Confirm the alarm subscription email. Without a Route 53 zone, add the records from the `dns_records_to_add` output.

### 4.5 Secrets

```bash
infra/aws/scripts/init-secrets.sh staging
```

Generates `DATA_KEYS` and `LOOKUP_KEY` and asks (hidden input) for the provider keys. **Back up `DATA_KEYS` and
`LOOKUP_KEY` somewhere offline and separate** (a password manager vault two people control): without them, sealed
data can't be read.

### 4.6 Ship

Push to `main` (or run the Deploy workflow). The workflow builds the images, then:

1. `deploy.sh`: new Lambda versions → database migrations → start up checks on the new versions → move the `live`
   aliases → `https://api…/readyz` end to end, rolling the aliases back if it fails;
2. `publish_web.sh`: builds the dashboard, writes each site's `lumio-config.js` (API address, licensee details;
   nothing secret), uploads, and clears the CDN cache.

### 4.7 Staff users

```bash
aws cognito-idp admin-create-user --user-pool-id <staff_user_pool_id output> --username jane@yourco.com.au \
  --user-attributes Name=email,Value=jane@yourco.com.au Name=email_verified,Value=true
aws cognito-idp admin-add-user-to-group --user-pool-id <pool> --username jane@yourco.com.au --group-name lumio-broker
```

They get a temporary password by email, set their own and enrol an authenticator app on first sign in. Managers
(`lumio-manager`) can approve applications once every identity check has passed; only `lumio-admin` can approve a
referred identity check.

### 4.8 Production

Repeat 4.4 and 4.5 with `envs/production` and `production.tfvars` (three NAT gateways, bigger database range, longer
log retention, real providers). Then every push to `main` that passes staging waits for a reviewer's approval in
GitHub and deploys the same image digests to production.

## 5. Before customers use it

- **SES production access:** request it in the SES console (staging starts in the sandbox: only verified addresses
  receive email). Set up DMARC for the domain.
- **SMS sender ID:** register `LumioFin` (or yours) on the ACMA sender ID register, and ask AWS to raise the SMS spend
  limit beyond the default.
- **OrigoID:** point its webhook at `https://api.<domain>/v1/webhooks/origoid` and confirm the request and webhook
  format against their documentation (Lumio's adapter follows the contract we were given; it's untested against
  their live service).
- **Providers:** production refuses to start with simulated bureau, bank, identity or collateral providers.
- **Copy and legal sign off:** `docs/COPY_REVIEW.md`.
- **A penetration test** of staging before launch, and a restore test of an Aurora snapshot.

## 6. Day to day

| Task | How |
|---|---|
| Deploy | Merge to `main`. Production after approval. |
| Roll back code | Re-run an earlier successful Deploy run, or `aws lambda update-alias --function-name lumio-<env>-api --name live --function-version <previous>` (same for worker and llm). Migrations are forward only: write a new one to undo a schema change. |
| Rotate the data key | `init-secrets.sh <env> rotate-data-key`, then deploy. New data uses the new key; old keys keep opening old data. Re-sealing old rows is a separate job, if ever needed. |
| Rotate generated secrets | `terraform apply -replace=random_password.<name>` then deploy. The origin secret accepts two values during a change (`ORIGIN_VERIFY_SECRETS` is a list). |
| Database admin password | Managed and rotated by RDS; nothing to do. |
| Remove a staff member | `aws cognito-idp admin-disable-user`, then `admin-user-global-sign-out`. |
| Logs | CloudWatch `/aws/lambda/lumio-<env>-*` (JSON, no personal data). |

## 7. Known gaps

- Rate limits in Redis let requests through if Redis is down (sign in codes don't: they answer "try again").
- Sending a sign in code takes slightly longer when the account exists (the email or SMS goes out in the request).
  Moving it to the job queue would remove that timing difference.

- Not yet applied to a real AWS account (see the status note at the top).
- Provider lock files (`.terraform.lock.hcl`) are not committed yet: create them with a first `terraform init` and
  commit them (then remove the rule in `infra/aws/.gitignore`).
- Live digital currency reads exist for wallets (Bitcoin, Ethereum) and Binance; other exchanges stay off in live mode
  until their adapters are written.
- The dashboard's vehicle marketplace (AutoPass) is still the in-browser preview.
- `apps/journey/site` is the compiled v2.8 journey with small runtime patches for live mode. Its matching source isn't
  in this repository yet (`apps/web` is v2.4); bring the v2.8 source in to rebuild it normally.
