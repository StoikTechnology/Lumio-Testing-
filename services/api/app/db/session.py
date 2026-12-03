"""Async SQLAlchemy engine and session dependency."""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

_engine: AsyncEngine | None = None
_sessions: async_sessionmaker[AsyncSession] | None = None


def iam_token(url: str, region: str) -> str:
    """A 15 minute IAM authentication token for the database user in `url` (Aurora IAM database auth).
    The API's role has rds-db:connect for that user only; no database password exists anywhere."""
    import boto3
    from sqlalchemy.engine import make_url

    u = make_url(url)
    return boto3.client("rds", region_name=region).generate_db_auth_token(DBHostname=u.host, Port=u.port or 5432, DBUsername=u.username,
                                                                          Region=region)


def engine() -> AsyncEngine:
    global _engine, _sessions
    if _engine is None:
        s = get_settings()
        _engine = create_async_engine(s.database_url, pool_pre_ping=True, pool_size=s.db_pool_size, max_overflow=s.db_max_overflow,
                                      pool_recycle=600)
        if s.database_iam_auth:

            @event.listens_for(_engine.sync_engine, "do_connect")
            def _token(dialect, conn_rec, cargs, cparams):  # type: ignore[no-untyped-def]
                # Every new connection gets a fresh token (they're valid for 15 minutes; pool_recycle is 10).
                cparams["password"] = iam_token(s.database_url, s.aws_region)

        _sessions = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


def sessions() -> async_sessionmaker[AsyncSession]:
    engine()
    assert _sessions is not None
    return _sessions


async def get_session() -> AsyncIterator[AsyncSession]:
    async with sessions()() as session:
        yield session


async def dispose() -> None:
    global _engine, _sessions
    if _engine is not None:
        await _engine.dispose()
    _engine, _sessions = None, None
