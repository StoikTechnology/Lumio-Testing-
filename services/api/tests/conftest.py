"""Shared test configuration. Integration tests need Postgres + Redis:
TEST_DATABASE_URL (default postgresql+asyncpg://lumio:lumio@localhost:5432/lumio_test)
TEST_REDIS_URL    (default redis://localhost:6379/15)."""

import os

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("LOG_LEVEL", "WARNING")
os.environ.setdefault("LUMIO_ENGINE_NOW", "2026-10-19T10:00:00")  # the frozen fixtures' era (app/core/clock.py)
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql+asyncpg://lumio:lumio@localhost:5432/lumio_test")
os.environ["REDIS_URL"] = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")
os.environ.setdefault("DATA_KEYS", "k2:" + "22" * 32 + ",k1:" + "11" * 32)
os.environ.setdefault("STAFF_TOKENS", "staff-manager:Morgan Manager:manager,staff-broker:Blake Broker:broker")
