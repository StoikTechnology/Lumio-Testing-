# Lumio core API, job worker and migrations: one build, three targets.
# Build from the repo root:
#   docker build -f services/api/Dockerfile --target server     -t lumio-api .   (docker compose, any container host)
#   docker build -f services/api/Dockerfile --target lambda-api -t lumio-api-lambda .   (AWS Lambda behind API Gateway)
#   docker build -f services/api/Dockerfile --target lambda-jobs -t lumio-jobs-lambda .  (worker and migrate functions)
ARG PYTHON_IMAGE=python:3.12-slim-bookworm
FROM ${PYTHON_IMAGE} AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 LUMIO_CONTRACTS_DIR=/app/contracts
WORKDIR /app/services/api
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv PATH=/opt/venv/bin:$PATH
# Locked, reproducible dependencies (uv.lock); production deps only.
COPY services/api/pyproject.toml services/api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project && rm /usr/local/bin/uv
COPY contracts/reference-data /app/contracts/reference-data
COPY services/api/app ./app
COPY services/api/alembic ./alembic
COPY services/api/alembic.ini ./
RUN useradd --system --uid 10001 lumio

# ── container host (docker compose) ──────────────────────────────────────────
FROM base AS server
RUN mkdir -p /data/documents && chown lumio /data/documents
USER lumio
ENV STORAGE_DIR=/data/documents FORWARDED_ALLOW_IPS=127.0.0.1
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s CMD python -c "import urllib.request,sys;sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz').status==200 else 1)"
# X-Forwarded-For is honoured only from FORWARDED_ALLOW_IPS (your load balancer). Never "*".
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips \"${FORWARDED_ALLOW_IPS:-127.0.0.1}\""]

# ── AWS Lambda: the API (uvicorn behind the Lambda Web Adapter extension) ─────────────
FROM base AS lambda-api
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter
USER lumio
# The adapter forwards API Gateway requests to uvicorn on 8080 and waits for /healthz before the first one.
# No proxy headers: the client address comes from CloudFront's header (CLIENT_IP_HEADER), checked with OriginVerify.
ENV AWS_LWA_PORT=8080 AWS_LWA_READINESS_CHECK_PATH=/healthz AWS_LWA_INVOKE_MODE=buffered \
    DB_POOL_SIZE=2 DB_MAX_OVERFLOW=2 EXTRACT_INLINE=false
CMD ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8080", "--no-server-header", "--timeout-keep-alive", "60"]

# ── AWS Lambda: worker and migrations (plain handlers, Lambda runtime interface client) ──
FROM base AS lambda-jobs
USER lumio
ENV DB_POOL_SIZE=2 DB_MAX_OVERFLOW=0
ENTRYPOINT ["/opt/venv/bin/python", "-m", "awslambdaric"]
# The function's image config picks the handler: app.lambda_handlers.worker | app.lambda_handlers.migrate
CMD ["app.lambda_handlers.worker"]
