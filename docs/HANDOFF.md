# Developer handoff

This is the state of Lumio at v2.0.0 (October 2026), after the move to the team's stack: what is real, what is still a demo stand-in, and what must happen before customers use it.

**Status:**
- `make check` passes: ruff, ESLint, strict `tsc`; 1,931 API tests (113 skipped: parity cases that don't apply), 397 LLM-service tests and 13 web tests; contract and fixture drift checks; both web builds.
- An end-to-end browser run passed against the real API, worker, LLM service, Postgres and Redis. It covered:
  - a consumer car loan through to submit, with a payslip upload;
  - a business application with a director invite;
  - the staff console;
  - the API going offline.
- Docker images were **not** built in the development sandbox (no Docker daemon). CI builds them on every pull request. `docker compose config` validates.

How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md). How the engines decide: [ENGINE.md](ENGINE.md).

## 1. Demo vs live

| Area | Today | To go live | Where |
|---|---|---|---|
| Anika (payslips, explanations) | Claude when `ANTHROPIC_API_KEY` is set. Without a key, development runs rules-only (staging and production refuse to start) | Production key from the secrets manager; confirm Anthropic data-retention and processing terms with compliance (APP 8 cross-border disclosure) | `services/llm` (README) |
| Credit file | Simulated, deterministic by applicant | Equifax adapter (stub exists) under your subscriber agreement; keep the soft-quote enquiry until submit | `services/api/app/services/bureau.py` |
| Invite email / SMS | Logged to the console in development; **raises in production** | Plug in your provider (e.g. SES + an SMS gateway) | `services/api/app/services/notify.py` |
| Staff sign-in | Static tokens (`STAFF_TOKENS="token:name:role"`) | Put `/v1/staff/*` behind your identity provider (OIDC) and map groups to broker / manager / admin | `services/api/app/api/deps.py` |
| Document storage | Local disk | `STORAGE_BACKEND=s3` with an SSE-KMS bucket in `ap-southeast-2` | `services/api/app/services/storage.py` |
| Bank statements | The customer's on-screen connection is simulated and ignored by the engines; staff can record verified bank conduct | Open-banking / CDR provider (e.g. Basiq, illion) posting to the API | `apps/web/src/screens/ConnectBanksScreen.tsx`, `/v1/staff/applications/{id}/bank` |
| Account sign-up codes | Simulated (accepts any 6 digits) | Real email + SMS verification from your identity provider | `apps/web/src/screens/CreateAccount.tsx` |
| Address search | OpenStreetMap fallback | `VITE_GOOGLE_MAPS_API_KEY` (Places API New, domain-restricted) | `apps/web/src/services/addressLookup.ts` |
| ABN verification | The API re-checks every ABN with the ABR during `harden` (sealed 24 h Redis cache). Without `ABR_GUID`, only the 4 fictional demo ABNs verify (dev/test only); every other business is **unverified**: ABN age and status unknown, the ABN rule pending, full doc. Customers can also enter business details manually if the lookup fails | `ABR_GUID` on the API (and `VITE_ABR_GUID` for the browser's search-as-you-type) | `services/api/app/services/abr.py`, `apps/web/src/services/abnLookup.ts` |
| Director lookup | Demo directors | Backend proxy to ASIC data via `VITE_DIRECTOR_LOOKUP_URL` | `apps/web/src/services/abnLookup.ts` |
| Vehicle search, rego/VIN, PPSR | Sample catalogue | Backend proxy to RedBook / Glass's / Blue Flag and PPSR via `VITE_VEHICLE_API_URL` (contract in the file header). The API is the natural home for that proxy | `apps/web/src/services/vehicleData.ts` |
| Approval likelihood | Rules-based, uncalibrated | Record lender outcomes (the workflow already captures approved / declined), then calibrate per lender | `services/api/app/engine/pricing/approval_estimate.py` |

## 2. Go-live checklist

**Security and privacy**
- [ ] `ENVIRONMENT=production` for the API and LLM service. This removes `/docs`, removes `devPartyToken`/`devCode` from invite responses, and requires real keys.
- [ ] `DATA_KEYS` from the secrets manager, with a rotation plan: add the new key first in the list and keep the old one until re-encrypted.
- [ ] `CORS_ORIGINS` limited to the production journey domains; TLS everywhere; the LLM service reachable only from the API's network.
- [ ] Staff auth through OIDC (above). The customer build deployed with `VITE_PROTOTYPE_TOOLS=off`; the staff build only on an internal domain.
- [ ] Compliance has reviewed:
  - the privacy declarations and credit-check consent (`contracts/reference-data/privacy.json`);
  - the repayment disclosure (`apps/web/src/data/legalDisclosures.ts`);
  - the licensee details (`VITE_LICENSEE_NAME`, `VITE_ACL_NUMBER`, `VITE_LICENSEE_ABN`, `VITE_CREDIT_GUIDE_URL`, `VITE_PRIVACY_URL`);
  - using Claude to read payslips (APP 8, retention).
- [ ] Log retention and access agreed. The API masks personal data in audit events; the dev invite logger only runs outside production.

**Integrations**
- [ ] Anthropic key; models confirmed (`LLM_MODEL=claude-sonnet-5-5`, `LLM_EXPLAIN_MODEL=claude-haiku-4-5-20251001`).
- [ ] Email/SMS provider in `notify.py`; bureau adapter signed off; S3 bucket and KMS key.
- [ ] Production keys for Google Places, ABR (`ABR_GUID` on the API **and** `VITE_ABR_GUID`), director lookup, vehicle data and PPSR.
- [ ] `FORWARDED_ALLOW_IPS` on the API set to the load balancer's addresses, so rate limits see real client IPs.

**Operations**
- [ ] Managed Postgres 16 (backups, point-in-time recovery) and Redis 7. Run `alembic upgrade head` before each release.
- [ ] At least one worker process. Alert on dead jobs (`GET /v1/staff/jobs`, status `dead`).
- [ ] Health checks: API `/healthz` + `/readyz`, LLM `/healthz`. Request ids (`X-Request-Id`) flow through the logs.
- [ ] Error reporting (e.g. Sentry) wired into both services and the web `ErrorBoundary`.
- [ ] Lender policy kept current (ENGINE.md → "Changing policy safely").

## 3. Working on the code

- **Conventions:** [AGENTS.md](../AGENTS.md).
- **Adding a field to a screen:**
  1. Add it to `JourneyState` (`apps/web/src/types/journey.ts`) and the screen.
  2. If it's mandatory, add it to both `apps/web/src/validations/screenRequirements.ts` and `services/api/app/validation/requirements.py`.
  3. Map it in `services/api/app/aion/mapping.py`, plus `schema.py` if the field is required.
  4. If the engines use it, update `app/engine/` and review the fixture changes (`make fixtures`).
  5. Run `make openapi` if a response changed, then `make check`.
- **Changing an API response:** update the Pydantic schema, then `make openapi`. This regenerates `contracts/api/openapi.json` and the web's `api.gen.ts`; commit both.
- **Changing a section's shape:** bump `AION_SCHEMA_VERSION` in `mapping.py` when stored data changes incompatibly.

## 4. Known limitations

- **Estimates need the API.** Since the engines run only in Python, the journey has no offline mode. If the API is unreachable, Anika Live shows "offline", keeps its last result and retries.
- **Before a credit check, estimates use no credit score.** The previous browser engine assumed 745, so early estimates are more conservative than they used to be.
- **The staff console's what-ifs flow into Your matches.** For example, a demo credit score shapes the matches shown; the lender picked there is re-checked on the server at submit.
- **Claude's structured-output limit:** the payslip schema uses 16 of Claude's 16 allowed nullable fields. A new field must be non-nullable or replace one (`services/llm/app/extract/schema.py`).
- **Anika's time budget:** each payslip extraction gets at most 50 s (25 s per attempt, 1 retry) and each explanation 20 s, inside the API's 60 s / 30 s limits. Past that, the rules result or template is returned, and a rules fallback is cached for 10 minutes so retries don't bill Claude twice. The service refuses to start in production if the budgets don't fit, or if `ANTHROPIC_LOG`/`OPENAI_LOG` debug logging is on.
- **Unverified businesses** (no `ABR_GUID`, or the ABR is unreachable) are priced on an assumed 24-month ABN age for lender matching, labelled as an assumption for staff, with the ABN rule pending until verified.
- **Prompt caching is set up but inactive:** the prompts are below Claude's minimum cacheable length. It turns on automatically if they grow.
- **The Lender Metrix port is mechanical:** `app/engine/lender_metrix/engine.py` mirrors the vendored matrix line for line. Treat it as data: change it only when re-vendoring, and review the fixtures.
- **Some lender fields are unpublished** (shown as "Lender to confirm" in the console). The engine flags them rather than guessing.
