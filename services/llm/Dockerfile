# Anika LLM service. Build from the repo root:
#   docker build -f services/llm/Dockerfile --target server -t lumio-llm .          (docker compose)
#   docker build -f services/llm/Dockerfile --target lambda -t lumio-llm-lambda .   (AWS Lambda function URL, IAM auth)
ARG PYTHON_IMAGE=python:3.12-slim-bookworm
FROM ${PYTHON_IMAGE} AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/services/llm
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv PATH=/opt/venv/bin:$PATH
COPY services/llm/pyproject.toml services/llm/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project && rm /usr/local/bin/uv
COPY services/llm/app ./app
RUN useradd --system --uid 10002 anika

FROM base AS server
USER anika
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s CMD python -c "import urllib.request,sys;sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8090/healthz').status==200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090"]

FROM base AS lambda
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter
USER anika
ENV AWS_LWA_PORT=8090 AWS_LWA_READINESS_CHECK_PATH=/healthz AWS_LWA_INVOKE_MODE=buffered
CMD ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8090", "--no-server-header"]
