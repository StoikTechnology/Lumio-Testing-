"""AWS Lambda entry points that aren't HTTP (the API itself runs uvicorn behind the Lambda Web Adapter).

    worker   the job queue: invoked by SQS ("work is due") and by an EventBridge schedule (retries,
             backoff). Drains due jobs until none are left or the invocation is nearly out of time.
    migrate  `alembic upgrade head`, invoked once by the deploy workflow before new code takes traffic.

Each invocation runs its own event loop, so database connections are closed before returning.
"""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.logging import setup_logging

log = logging.getLogger("lumio.lambda")
SAFETY_MS = 60_000  # stop taking new jobs with a minute left (a payslip extraction can take 50 s)


def _refuse_bad_settings() -> None:
    problems = get_settings().deployment_problems()
    if problems:
        raise RuntimeError("Refusing to run with development settings: " + "; ".join(problems))


async def _drain(remaining_ms: Any) -> int:
    from app.db.session import dispose, sessions
    from app.services.jobs import run_one

    done = 0
    try:
        while remaining_ms() > SAFETY_MS and await run_one(sessions()):
            done += 1
    finally:
        await dispose()
    return done


def worker(event: dict[str, Any], context: Any) -> dict[str, Any]:
    setup_logging(get_settings().log_level)
    _refuse_bad_settings()
    remaining = getattr(context, "get_remaining_time_in_millis", lambda: 900_000)
    done = asyncio.run(_drain(remaining))
    source = "sqs" if event.get("Records") else "schedule"
    log.info("job worker ran", extra={"jobs": done, "source": source})
    # SQS: the wake-up message is deleted whatever happened (the job rows carry the retries).
    return {"batchItemFailures": [], "jobs": done}


def migrate(event: dict[str, Any], context: Any) -> dict[str, Any]:
    import os

    s = get_settings()
    setup_logging(s.log_level)
    _refuse_bad_settings()
    app_url, admin_url = s.database_url, s.database_url
    if s.database_admin_secret_arn:
        # Migrations run as the cluster admin (RDS manages and rotates its password); the API never has it.
        admin_url = _admin_url(app_url, s.database_admin_secret_arn, s.aws_region)
        os.environ["DATABASE_URL"], os.environ["DATABASE_IAM_AUTH"] = admin_url, "false"
        get_settings.cache_clear()
    from alembic.config import Config

    from alembic import command

    root = Path(__file__).resolve().parents[1]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    command.upgrade(cfg, "head")
    if s.database_admin_secret_arn:
        asyncio.run(_grant_app_role(admin_url, app_url))
    log.info("migrations applied")
    return {"status": "ok"}


# The API's database user: no password, IAM authentication only (rds_iam), data access only, and audit
# events are append only.
APP_ROLE_SQL = [
    """DO $$ BEGIN
         IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{user}') THEN CREATE ROLE "{user}" LOGIN; END IF;
       END $$""",
    'GRANT rds_iam TO "{user}"',
    'GRANT CONNECT ON DATABASE "{db}" TO "{user}"',
    'GRANT USAGE ON SCHEMA public TO "{user}"',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "{user}"',
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "{user}"',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "{user}"',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "{user}"',
    'REVOKE UPDATE, DELETE ON audit_events FROM "{user}"',
]


def _admin_url(app_url: str, secret_arn: str, region: str) -> str:
    from sqlalchemy.engine import make_url

    from app.core.aws_secrets import read_json

    secret = read_json(secret_arn, region)
    return make_url(app_url).set(username=secret["username"], password=secret["password"]).render_as_string(hide_password=False)


async def _grant_app_role(admin_url: str, app_url: str) -> None:
    from sqlalchemy import text
    from sqlalchemy.engine import make_url
    from sqlalchemy.ext.asyncio import create_async_engine

    u = make_url(app_url)
    user, db = u.username, u.database
    if not user or not db or not user.replace("_", "").isalnum():
        raise RuntimeError("DATABASE_URL must name the app user and database")
    eng = create_async_engine(admin_url)
    try:
        async with eng.begin() as conn:
            for sql in APP_ROLE_SQL:
                await conn.execute(text(sql.format(user=user, db=db)))
    finally:
        await eng.dispose()
