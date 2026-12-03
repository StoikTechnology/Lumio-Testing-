# Architecture

## Services

| Service | Runs as | Talks to | Owns |
|---|---|---|---|
| **web** (`apps/web`) | Static files (nginx or a CDN), two builds: customer and staff | core API only | Nothing persistent. The resume token, portal session and staff token are kept in `sessionStorage` |
| **core API** (`services/api`) | `uvicorn app.main:app` (stateless, scale horizontally) | Postgres, Redis, LLM service, bureau, document storage | All application data. It is the system of record and serves the Aion staff workspace |
| **worker** (`services/api`) | `python -m app.worker` (one or more) | Postgres, LLM service, email/SMS provider | Background jobs: party invites, deferred payslip extraction |
| **LLM service** (`services/llm`) | `uvicorn app.main:app`, internal only (bearer service token) | Claude (Anthropic API), Redis | Nothing persistent. It caches extraction results by document hash |
| **PostgreSQL 16** | Managed database (RDS / Cloud SQL / Azure) | | System of record |
| **Redis 7** | Managed cache | | Engine-result cache, rate limits, idempotent replies. Redis is never the source of truth: if it is down, the API keeps working without cache or rate limits |

**Aion (Anika workplace)** is the staff side of the core API (`/v1/staff/*`): the credit queue, assignment, stages, notes, timeline, decision records, credit reports, the jobs view and pricing controls. There is no separate Aion system to sync with. Postgres is the record.

## Request flows

**Live estimate (Anika Live, Your matches).**
1. On every change, the browser posts the journey state to `POST /v1/estimate`, or `POST /v1/applications/{id}/estimate` once an application exists. Requests are debounced at 300 ms, and stale requests are aborted.
2. The API hardens the state: server-held facts replace anything the customer could inflate (verified payslips, credit file, bank data, pricing controls, the ABN re-checked with the ABR, a single applicant director).
3. It runs the engines, with results cached in Redis (`X-Assessment-Cache: hit|miss`).
4. It returns the **customer view**. Nothing is saved.

**Journey save (Continue).** `PUT /v1/applications/{id}/journey` with the journey state, the screen id and `stateVersion` (optimistic concurrency: a stale version gets 409). The API:
1. hardens the state and runs the engines;
2. enforces that screen's mandatory fields (`app/validation/requirements.py`);
3. maps the state into versioned **sections** (`app/aion/mapping.py`) and validates them (`app/aion/schema.py`);
4. stores each changed section sealed (AES-256-GCM);
5. writes an audit event and returns the customer view.

After the privacy screen, with consent, it pulls the credit file (soft enquiry). The customer only ever sees the band.

**Documents.** `POST /v1/applications/{id}/documents` (multipart).
1. The API checks the type and size (`MAX_UPLOAD_MB`), hashes the file and stores it encrypted (local disk in development, S3 with SSE-KMS in production).
2. For payslips, it calls the LLM service: Claude extraction plus the rules cross-check.
3. If the LLM service is down, an `extract_document` job retries later, and the journey shows "queued" and polls.
4. Only server-extracted payslips feed income verification.

**Create account.** `POST /v1/applications/{id}/account/codes` sends a 6 digit code to the email and another to the mobile through the notify adapter (`NOTIFY_PROVIDER`; development logs them and its answers include `devCodes`). Codes are stored hashed in Redis for 10 minutes; sending is limited to one every 30 seconds and 5 an hour per channel (plus a per IP limit), and `POST …/account/verify` allows 5 wrong attempts. The verified contact is sealed on the application (`GET …/account`).

**Connect your bank.** `POST /v1/applications/{id}/bank/connect` (institutions, months, consent) goes through the open banking provider adapter (`app/services/bank_provider.py`, `BANK_PROVIDER`: `simulated` in development and the demo, refused in production; `openbanking` for an accredited provider). Only the provider's answer sets `bank_connected` / `bank_conduct`; the journey state's own bank fields are always dropped. `GET …/bank` polls a pending consent; `DELETE …/bank` revokes it.

**Directors and joint applicants.**
1. `POST /v1/applications/{id}/parties` creates the party, with a 128-bit link token and a 6-digit code (both stored hashed), and queues a `notify` job (email the link, SMS the code).
2. The portal verifies the code (`POST /v1/portal/verify`: 5 attempts, 7-day link expiry) and receives a portal session. It then saves that person's own sections (`PUT /v1/portal/journey`).
3. The main applicant sees status only.

**Submit.** `POST /v1/applications/{id}/submit` (with an `Idempotency-Key`).
1. The API re-runs the engines and checks that the selected lender is still a top match.
2. It stores the decision of record (`assessments`, kind `submit`).
3. The application enters the credit queue at stage `new`.

**Staff (Aion workspace).** `/v1/staff/*` with `Authorization: Bearer <staff token>` (roles: broker, manager, admin).
- Workflow: `new → in_review ⇄ more_info → approved | declined; approved → settled`; withdrawn from any non-final stage. Approve, decline and settle need manager or admin.
- Every action is audited.
- `POST /v1/staff/assess` gives the full engine output, with one-off what-ifs, for the console.

## Data model (PostgreSQL)

| Table | Holds |
|---|---|
| `applications` | Lifecycle (`status`), queue (`stage`, `assignee`), product, current screen, latest journey state (sealed) + `state_version`, assessment summary (no PII), credit band, verified bank data, selected lender, resume-token hash |
| `sections` | One row per section version (`application`, `loan`, `applicant.personal`, `household`, `consents`, `business`, `directors`, …), payload sealed |
| `parties` | Directors / joint applicants: role, invite status, token and code hashes, attempts, portal session hash, their sealed sections |
| `documents` | Kind, owner, size, sha256, storage key, extraction (sealed), status |
| `credit_reports` | Bureau, enquiry type, score band, full report (sealed) |
| `assessments` | Engine results per screen save / submit / staff run: result (sealed), input hash, policy versions, duration |
| `jobs` | Background jobs: kind, payload (sealed), attempts, backoff, dead letter |
| `application_notes` | Staff notes (sealed) |
| `audit_events` | Who did what, when (personal data masked) |
| `pricing_controls` | Manager's brokerage / rate-flex settings and locks |
| `quote_log` | Actual lender quotes recorded by brokers (rate calibration) |

Migrations: `services/api/alembic/versions/` (`0001` initial, `0002` party one-time code and portal session, `0003` Aion system of record, `0004_account` verified contact and open banking connection).

## Security and privacy

- **Encryption at rest:** everything personal is sealed with AES-256-GCM before it reaches Postgres (`app/core/security.py`), as `v2.<kid>.<nonce>.<ciphertext>`. `DATA_KEYS` takes several keys (`k2:…,k1:…`): the first encrypts and all decrypt, so keys rotate without downtime. Documents use the storage layer's encryption (SSE-KMS).
- **Secrets are never stored in plain text:** resume tokens, party link tokens, one-time codes and portal sessions are stored as hashes and compared in constant time.
- **The customer view never includes internal policy detail:** it is built from explicit allow-lists (`app/services/customer_view.py`), with no rules, thresholds, risk grade, rate drivers, pricing flex, decision log, credit score or other parties' answers. A scanner (`tests/customer_safety.py`) checks every fixture through both estimate endpoints.
- **Redis holds only sealed data:** estimate caches store the sealed customer view; full assessments are sealed too.
- **Logging:** the API masks personal data in audit events. The LLM service never logs documents, prompts or extracted fields, and the provider SDKs' debug loggers are held at WARNING.
- **Abuse controls:** Redis rate limits on create / estimate / journey save, keyed on the real client IP (uvicorn resolves `X-Forwarded-For` only from `FORWARDED_ALLOW_IPS`); idempotent replies on credit check and submit; upload size and type checks; generic 401s that don't reveal which applications exist.
- **CORS** is limited to the journey origins in `CORS_ORIGINS`.

## Contracts and code generation

- `contracts/api/openapi.json` is exported from FastAPI (`make openapi`), and `apps/web/src/integrations/lumio/api.gen.ts` is generated from it. CI fails if either is stale.
- `contracts/reference-data/*.json` (products, screens, income types, purposes, privacy declarations, assessment limits and labels) is read by both Python and TypeScript.
- `contracts/fixtures/` holds the frozen engine outputs. See its README and the policy-change steps in [ENGINE.md](ENGINE.md).

## Deploying

- **Images:** `services/api/Dockerfile` (the API, worker and migrations share one image with different commands), `services/llm/Dockerfile` and `apps/web/Dockerfile` (`BUILD_MODE=customer|production`; `VITE_*` values are baked in at build time, so build once per environment). `infra/docker-compose.yml` shows the wiring.
- **Health:** `/healthz` (alive) and `/readyz` (Postgres reachable) on the API; `/healthz` on the LLM service.
- **Release order:** run `alembic upgrade head` (the `migrate` service in compose) before starting new API or worker versions.
