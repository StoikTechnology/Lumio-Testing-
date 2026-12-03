# Lumio: developer commands. `make help` lists them.
# Native development needs Python 3.12 + uv, Node 22, and Postgres 16 + Redis 7 (`make deps` starts both in Docker).

SHELL := /bin/bash
API := services/api
LLM := services/llm
WEB := apps/web
COMPOSE := docker compose -f infra/docker-compose.yml
export UV_PROJECT_ENVIRONMENT := .venv

.DEFAULT_GOAL := help
# Sample licensee details so `make check` can run the production builds (real values come from each environment).
SAMPLE_LICENSEE := VITE_LUMIO_API_URL=https://api.example.invalid VITE_LICENSEE_NAME="Example Credit Pty Ltd" VITE_LICENSEE_ABN="51 824 753 556" VITE_ACL_NUMBER=123456 VITE_CREDIT_GUIDE_URL=https://example.invalid/credit-guide.pdf VITE_PRIVACY_URL=https://example.invalid/privacy
.PHONY: help setup deps migrate api worker llm web staff up down test test-api test-llm test-web lint check openapi fixtures clean

help: ## Show this list
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

setup: ## Install everything (uv venvs for both services, npm for the web)
	cd $(API) && uv sync --frozen
	cd $(LLM) && uv sync --frozen
	cd $(WEB) && npm ci

deps: ## Start Postgres + Redis only (Docker)
	$(COMPOSE) up -d postgres redis

migrate: ## Apply database migrations
	cd $(API) && .venv/bin/alembic upgrade head

api: ## Core API on :8000 (reload)
	cd $(API) && .venv/bin/uvicorn app.main:app --reload --port 8000

worker: ## Background job worker (invites, deferred payslip extraction)
	cd $(API) && .venv/bin/python -m app.worker

llm: ## Anika LLM service on :8090 (Claude; LLM_PROVIDER=none for offline)
	cd $(LLM) && .venv/bin/uvicorn app.main:app --reload --port 8090

web: ## Customer journey dev server on :5173
	cd $(WEB) && npm run dev:customer

staff: ## Staff build (journey + assessment console) dev server on :5173
	cd $(WEB) && npm run dev

up: ## Whole stack in Docker (see infra/docker-compose.yml)
	$(COMPOSE) up --build

down: ## Stop the Docker stack
	$(COMPOSE) down

test: test-api test-llm test-web ## All tests

test-api: ## API tests (needs Postgres + Redis; see services/api/tests/conftest.py)
	cd $(API) && .venv/bin/python -m pytest -q

test-llm: ## LLM service tests (no network)
	cd $(LLM) && .venv/bin/python -m pytest -q

test-web: ## Web tests
	cd $(WEB) && npm test

lint: ## Ruff (both services), ESLint + tsc (web)
	cd $(API) && .venv/bin/ruff check app tests scripts alembic
	cd $(LLM) && .venv/bin/ruff check . && .venv/bin/ruff format --check .
	cd $(WEB) && npm run lint && npm run lint:css && npm run content:lint && npm run typecheck

openapi: ## Re-export contracts/api/openapi.json and regenerate the web's API types
	cd $(API) && .venv/bin/python scripts/export_openapi.py
	cd $(WEB) && npm run api:types

fixtures: ## Show which engine fixtures a policy change would alter (make fixtures WRITE=1 to rewrite)
	cd $(API) && .venv/bin/python scripts/regenerate_fixtures.py $(if $(WRITE),--write,)

check: lint test ## Everything CI runs (except Docker builds)
	cd $(API) && .venv/bin/python scripts/export_openapi.py --check
	cd $(API) && .venv/bin/python scripts/regenerate_fixtures.py
	cd $(WEB) && npm run api:check
	cd $(WEB) && $(SAMPLE_LICENSEE) npx vite build && $(SAMPLE_LICENSEE) npx vite build --mode customer --outDir dist-app && npm run build:demo

clean: ## Remove build output and caches
	rm -rf $(WEB)/dist $(WEB)/dist-app
	find . -name __pycache__ -type d -prune -exec rm -rf {} + ; find . -name .pytest_cache -type d -prune -exec rm -rf {} +
