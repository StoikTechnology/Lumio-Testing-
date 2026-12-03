# Lumio

Unified Loans' loan application platform: the customer journey (personal and business), the assessment engines, Anika (Claude) and the Aion staff workspace.

| Part | Stack | Folder |
|---|---|---|
| Customer journey + staff console (source) | TypeScript · React 19 · Vite | `apps/web` |
| Customer journey as deployed (compiled v2.8 build, live API mode) | static files | `apps/journey/site` |
| Customer dashboard | TypeScript · Next.js (static export) | `apps/dashboard` |
| Core API: journey intake, engines, Aion workspace | Python 3.12 · FastAPI · SQLAlchemy 2 (async) · Alembic | `services/api` |
| Anika LLM service: payslip extraction, explanations | Python 3.12 · FastAPI · Claude (Anthropic API) | `services/llm` |
| System of record | PostgreSQL 16 | via `services/api` |
| Cache, rate limits, idempotent replies | Redis 7 | via both services |
| Shared contract and reference data | OpenAPI · JSON | `contracts/` |

```
 Browser (apps/web)                   Core API (services/api)                        LLM service (services/llm)
 journey · Anika Live · console ──▶   /v1/estimate · /v1/applications/*  ──────────▶ /v1/extract/payslip  ──▶ Claude
 portal (directors, joint)      ──▶   /v1/portal/*                                   /v1/anika/explain
 staff console / workspace      ──▶   /v1/staff/*  (Aion: queue, notes, timeline)
                                       │ engines (Python only) · requirements · mapping
                                       ├── PostgreSQL (encrypted sections, parties, documents, decisions, jobs, audit)
                                       ├── Redis (engine cache, rate limits, idempotency)
                                       └── worker: python -m app.worker (invites, deferred extraction)
```

All credit logic runs in Python on the server. The browser shows what the API returns.

## Quick start

**Everything in Docker:**

```bash
cp infra/.env.example infra/.env          # optional: ANTHROPIC_API_KEY for Claude (blank = rules-only Anika)
docker compose -f infra/docker-compose.yml --env-file infra/.env up --build
```

| URL | What |
|---|---|
| http://localhost:8080 | Customer journey |
| http://localhost:8081 | Staff build with the assessment console (sign in with `dev-staff-token`) |
| http://localhost:8000/docs | API docs (OpenAPI) |

**Native development, with hot reload** (Python 3.12 + [uv](https://docs.astral.sh/uv/), Node 22):

```bash
make setup          # uv venvs + npm ci
make deps           # Postgres + Redis in Docker (or use your own)
make migrate
make api            # :8000      ┐
make worker         #            │ one terminal each
make llm            # :8090      │ (LLM_PROVIDER=none in services/llm/.env for offline)
make web            # :5173      ┘ (make staff for the console build)
```

Each service reads its own `.env`: copy `services/api/.env.example`, `services/llm/.env.example` and `apps/web/.env.example`.

## Checks

```bash
make check          # what CI runs: ruff, eslint, tsc, all tests, contract + fixture drift, both web builds
make test           # API (Postgres + Redis) · LLM (mocked Claude, no network) · web
```

CI (`.github/workflows/ci.yml`) runs the same checks plus Docker image builds on every pull request.

## Repository map

```
apps/web/                 React + TypeScript journey, director/joint portal, staff console
  src/integrations/lumio/   typed API client (api.gen.ts is generated from contracts/api/openapi.json)
  src/hooks/useAssessment.ts  live estimates from the API (debounced, cached, offline-aware)
services/api/
  app/engine/             assessment engines (Python only); see docs/ENGINE.md
  app/api/v1/             routes: applications, estimate, documents, parties/portal, staff, reference
  app/services/           journey (save, harden, assess), customer view, parties, workflow, jobs, bureau, storage, LLM client
  app/aion/               journey → Aion section mapping and schema
  app/db/ + alembic/      models and migrations
  tests/                  unit, integration (real Postgres + Redis), engine parity
services/llm/             Anika: Claude provider, rules parser fallback, guarded explanations
contracts/                openapi.json · reference-data/*.json (shared by Python and TS) · fixtures/ (frozen engine outputs)
apps/journey/site/        the journey that ships to apply.… and staff.… (lumio-config.js switches it from demo to the API)
apps/dashboard/           customer dashboard (my.…); live mode in src/shared/member/liveApi.ts
infra/                    docker-compose for the whole stack
infra/aws/                Terraform for AWS (bootstrap, staging, production) and the deploy scripts
.github/workflows/        CI, deploy (OIDC, staging then approved production), CodeQL
docs/                     ARCHITECTURE · ENGINE · HANDOFF · DEPLOY_AWS
```

## Going live on AWS

Serverless in Sydney (ap-southeast-2): CloudFront + WAF → API Gateway → Lambda (API, worker, Anika), Aurora
PostgreSQL Serverless v2, ElastiCache Valkey, S3, Cognito for staff, SES and SNS for messages. GitHub Actions
deploys with OIDC (no AWS keys in GitHub): every push to `main` goes to staging, then to production after approval.
**Step by step: [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md).**

## Where to read next

- **[docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md):** AWS architecture, security controls, first deploy, secrets, rotation, rollback.

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md):** request flows, data model, security, caching, the Aion workspace.
- **[docs/ENGINE.md](docs/ENGINE.md):** how a borrower is assessed, priced and ranked, and how to change policy safely.
- **[docs/HANDOFF.md](docs/HANDOFF.md):** what's demo and what's live, the go-live checklist, known limitations.
- **[services/llm/README.md](services/llm/README.md):** Claude models, settings and privacy.
- **[docs/CONTENT_STYLE.md](docs/CONTENT_STYLE.md):** how every customer-facing word is written (checked in CI).
- **[docs/COPY_REVIEW.md](docs/COPY_REVIEW.md):** legal wording and customer claims that need sign-off before go-live.
- **[AGENTS.md](AGENTS.md):** coding conventions for people and coding agents.
