import copy
import gzip
import json
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core import cache
from app.core.config import get_settings
from app.db.models import Base
from app.db.session import dispose, sessions
from app.engine import consolidation
from app.main import create_app
from app.services import llm_client
from app.services.jobs import drain_once

FIX = Path(__file__).resolve().parents[4] / "contracts/fixtures/engine/journey"


def fixture_state(name: str) -> dict:
    with gzip.open(FIX / f"{name}.json.gz", "rt") as f:
        return with_explicit_answers(json.load(f)["state"])


def with_explicit_answers(state: dict) -> dict:
    """The engine fixtures predate the answers the screens now ask for explicitly (DS-7, PF-9): "I don't have
    any assets / debts", confirmed living expenses and a middle name (or "I don't have a middle name"). Add them
    as a customer completing those screens would."""
    s = copy.deepcopy(state)
    if not s.get("middleName"):
        s.setdefault("noMiddleName", True)
    if not any((s.get("assets") or {}).values()):
        s.setdefault("noAssets", True)
    if not any((s.get("liabilities") or {}).values()) and not s.get("realEstateLinks"):
        s.setdefault("noLiabilities", True)
    s.setdefault("expensesConfirmed", True)
    # Debt consolidation: a loan larger than the debts it pays out says what the rest is for.
    plan = consolidation.summary(s)
    if plan is not None and plan["surplus"] > 0:
        s.setdefault("consolidationSurplusUse", "renovation")
    return s


@pytest_asyncio.fixture(scope="session", loop_scope="session")
async def database():
    eng = create_async_engine(get_settings().database_url)
    async with eng.begin() as conn:
        # A clean schema, so tables from older revisions (e.g. a previous outbox) don't block the reset.
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        await conn.run_sync(Base.metadata.create_all)
    await eng.dispose()
    yield
    await dispose()


@pytest_asyncio.fixture(loop_scope="session")
async def api(database):
    """An HTTP client bound to the ASGI app, plus a helper that runs the job worker until idle."""
    app = create_app()
    await cache.redis().flushdb()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:

        async def drain(rounds: int = 30) -> int:
            done = 0
            for _ in range(rounds):
                n = await drain_once(sessions())
                done += n
                if n == 0:
                    break
            return done

        client.drain = drain  # type: ignore[attr-defined]
        yield client


@pytest.fixture
def fake_llm(monkeypatch):
    """Payslip extraction stand-in: returns the extraction stored in a fixture payslip."""
    slips = fixture_state("strong")["payslips"]
    calls = []

    async def extract(data, file_name, content_type, transport=None):
        calls.append(file_name)
        p = copy.deepcopy(slips[(len(calls) - 1) % len(slips)])
        return {k: p[k] for k in ("status", "fields", "confidence", "warnings", "missing")} | {"method": "test-double"}

    monkeypatch.setattr(llm_client, "extract_payslip", extract)
    return calls


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


STAFF = {"Authorization": "Bearer staff-manager"}
BROKER = {"Authorization": "Bearer staff-broker"}
