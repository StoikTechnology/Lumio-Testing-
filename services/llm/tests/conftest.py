import os

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("REDIS_URL", os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/14"))
os.environ.setdefault("SERVICE_TOKEN", "svc-test")
# Hermetic: a developer's real key / gateway / model settings must not leak into tests (pydantic-settings and the SDKs read them).
for _var in [v for v in os.environ if v.startswith(("ANTHROPIC_", "OPENAI_", "AZURE_OPENAI_", "LLM_"))]:
    del os.environ[_var]
