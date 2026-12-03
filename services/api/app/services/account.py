"""Create account: send and check the email and mobile verification codes (rules: account_rules.py).

The code record lives in Redis (hashes only, with expiry); the attempt count is a separate key so a
wrong guess is counted atomically (INCR). Redis is required here: without it no code can be checked, so
the API answers 503 rather than letting anyone through. Codes go out through the notify adapter while
the customer waits. Once verified, the contact is sealed on the application (the system of record)."""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

import orjson
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import open_sealed, seal
from app.db.models import Application
from app.services import account_rules as rules
from app.services import notify
from app.services.audit import audit

log = logging.getLogger("lumio.account")

UNAVAILABLE = "We can't send verification codes right now. Try again in a few minutes."


def _key(app_id: str) -> str:
    return f"acct:{app_id}"


def _attempts_key(app_id: str) -> str:
    return f"acct:{app_id}:tries"


async def _load(app_id: str) -> dict[str, Any] | None:
    try:
        raw = await cache.redis().get(_key(app_id))
    except RedisError as e:
        log.warning("account codes unavailable: %s", e)
        raise ApiError(503, "codes_unavailable", UNAVAILABLE) from e
    return orjson.loads(raw) if raw else None


async def send_codes(session: AsyncSession, app: Application, email: str | None, mobile: str | None, channels: list[str]) -> dict[str, Any]:
    rules.check_can_verify(app.status)
    e, m = rules.check_contact(email, mobile)
    dest = {"email": e, "mobile": m}
    now = time.time()
    record = await _load(app.id)
    for c in channels:
        rules.check_send(record, c, dest[c], now)
    codes: dict[str, str] = {}
    for c in channels:
        codes[c] = rules.new_code()
        try:
            await notify.send_account_code(channel=c, destination=dest[c], code=codes[c])
        except (notify.NotifyUnavailable, NotImplementedError) as ex:
            log.error("verification code not sent: %s", ex)
            raise ApiError(503, "codes_unavailable", UNAVAILABLE) from ex
        record = rules.record_send(record, app.id, c, dest[c], codes[c], now)
    assert record is not None
    # The other channel keeps its code only while it still goes to the same place.
    for c in rules.CHANNELS:
        if c not in channels and record.get(c) not in (None, dest[c]):
            record["codes"].pop(c, None)
            record[c] = dest[c]
    try:
        pipe = cache.redis().pipeline()
        pipe.set(_key(app.id), orjson.dumps(record), ex=rules.RECORD_TTL_S)
        pipe.delete(_attempts_key(app.id))  # new codes: a fresh set of attempts
        await pipe.execute()
    except RedisError as ex:
        raise ApiError(503, "codes_unavailable", UNAVAILABLE) from ex
    audit(session, app_id=app.id, actor="applicant", action="account.code_sent", result=",".join(channels))
    dev = None if get_settings().is_production else codes
    return rules.sent_view(record, channels, now, dev)


async def verify_codes(session: AsyncSession, app: Application, email_code: str, mobile_code: str) -> dict[str, Any]:
    rules.check_can_verify(app.status)
    record = await _load(app.id)
    try:
        pipe = cache.redis().pipeline()
        pipe.incr(_attempts_key(app.id))
        pipe.expire(_attempts_key(app.id), rules.RECORD_TTL_S)
        attempts, _ = await pipe.execute()
    except RedisError as ex:
        raise ApiError(503, "codes_unavailable", UNAVAILABLE) from ex
    try:
        email, mobile = rules.check_codes(record, app.id, int(attempts), email_code, mobile_code, time.time())
    except ApiError as ex:
        audit(session, app_id=app.id, actor="applicant", action="account.code_failed", result=ex.code)
        raise
    app.contact_sealed = seal({"email": email, "mobile": mobile}, aad=app.id)
    app.contact_verified_at = datetime.now(UTC)
    try:
        await cache.redis().delete(_key(app.id), _attempts_key(app.id))
    except RedisError as ex:  # the codes expire on their own
        log.warning("could not clear used codes: %s", ex)
    audit(session, app_id=app.id, actor="applicant", action="account.verified")
    return status(app)


def status(app: Application) -> dict[str, Any]:
    contact = open_sealed(app.contact_sealed, aad=app.id) if app.contact_sealed else None
    return rules.status_view(contact, app.contact_verified_at.isoformat() if app.contact_verified_at else None)
