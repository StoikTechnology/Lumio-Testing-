"""app/api/v1/account.py: Create account (email and mobile verification codes). Nothing is sent in the
demo: the codes come back in the response (devCodes, as in development) and the screen shows them."""

from __future__ import annotations

import time
from typing import Any

from app.demo.http import Request, route
from app.demo.runtime import Runtime
from app.demo.store import Application, utcnow
from app.services import account_rules as rules


def _status(app: Application) -> dict[str, Any]:
    return rules.status_view(app.contact, app.contact_verified_at.isoformat() if app.contact_verified_at else None)


@route("GET", "/v1/applications/{app_id}/account")
def account_status(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    return _status(rt.applicant_app(req, app_id))


@route("POST", "/v1/applications/{app_id}/account/codes", status=202, exclude_unset=True)
def send_account_codes(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    channels = [c for c in rules.CHANNELS if c in (b.get("channels") or rules.CHANNELS)] or list(rules.CHANNELS)
    rules.check_can_verify(app.status)
    e, m = rules.check_contact(b.get("email"), b.get("mobile"))
    dest = {"email": e, "mobile": m}
    now = time.time()
    record = rt.store.account_codes.get(app.id)
    for c in channels:
        rules.check_send(record, c, dest[c], now)
    codes: dict[str, str] = {}
    for c in channels:
        codes[c] = rules.new_code()
        record = rules.record_send(record, app.id, c, dest[c], codes[c], now)
    assert record is not None
    for c in rules.CHANNELS:
        if c not in channels and record.get(c) not in (None, dest[c]):
            record["codes"].pop(c, None)
            record[c] = dest[c]
    rt.store.account_codes[app.id] = record
    rt.store.account_attempts[app.id] = 0
    rt.audit(app.id, "applicant", "account.code_sent", result=",".join(channels))
    return rules.sent_view(record, channels, now, None if rt.production else codes)


@route("POST", "/v1/applications/{app_id}/account/verify")
def verify_account_codes(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    rules.check_can_verify(app.status)
    attempts = rt.store.account_attempts.get(app.id, 0) + 1
    rt.store.account_attempts[app.id] = attempts
    try:
        email, mobile = rules.check_codes(
            rt.store.account_codes.get(app.id), app.id, attempts, b["emailCode"], b["mobileCode"], time.time()
        )
    except Exception as ex:
        rt.audit(app.id, "applicant", "account.code_failed", result=getattr(ex, "code", None))
        raise
    app.contact, app.contact_verified_at = {"email": email, "mobile": mobile}, utcnow()
    rt.store.account_codes.pop(app.id, None)
    rt.store.account_attempts.pop(app.id, None)
    rt.audit(app.id, "applicant", "account.verified")
    return _status(app)
