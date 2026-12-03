"""Alembic migrations build exactly the schema the models describe (no drift)."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, text

from app.db.models import Base

URL = os.environ.get("TEST_MIGRATION_DATABASE_URL")
ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.skipif(not URL, reason="set TEST_MIGRATION_DATABASE_URL to an empty database to test migrations")
def test_upgrade_head_matches_models():
    sync_url = URL.replace("+asyncpg", "+psycopg")
    eng = create_engine(sync_url)
    with eng.begin() as conn:
        conn.execute(text("drop schema public cascade; create schema public"))
    env = {**os.environ, "DATABASE_URL": URL}
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, env=env, check=True, capture_output=True)
    with eng.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    eng.dispose()
    assert diff == [], f"models and migrations differ — run `alembic revision --autogenerate`: {diff}"

    subprocess.run([sys.executable, "-m", "alembic", "downgrade", "base"], cwd=ROOT, env=env, check=True, capture_output=True)
