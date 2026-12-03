"""Account verification (Create account): a six digit code to the customer's email and another to their
mobile. The rules only, with no Redis, database or network (app/services/account.py keeps the codes in
Redis and sends them; the in-browser demo runtime keeps them in memory).

A code record is a plain JSON dict:

    {"email": "jane@example.com", "mobile": "+61412345678",
     "codes": {"email": {"hash": …, "expiresAt": 1760000600.0}, "mobile": {…}},
     "sends": {"email": [1760000000.0, …], "mobile": […]}}

Codes are stored only as hashes bound to the application, the channel and the destination, expire after
CODE_TTL_S, and stop working after MAX_ATTEMPTS wrong tries (the attempt count is kept apart from the
record so the API can increment it atomically). Sending is limited per channel: one send every
RESEND_AFTER_S and at most MAX_SENDS_PER_WINDOW in SEND_WINDOW_S."""

from __future__ import annotations

import re
import secrets
from typing import Any

from app.core.digest import sha256
from app.core.errors import ApiError

CHANNELS = ("email", "mobile")
CODE_TTL_S = 600
RESEND_AFTER_S = 30
SEND_WINDOW_S = 3600
MAX_SENDS_PER_WINDOW = 5
MAX_ATTEMPTS = 5
# How long Redis keeps a record: the send window (so the hourly limit survives expiry of the codes).
RECORD_TTL_S = SEND_WINDOW_S

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


def new_code() -> str:
    """A six digit verification code."""
    return f"{secrets.randbelow(10**6):06d}"


def normalise_mobile(raw: str | None) -> str | None:
    """An Australian mobile (04…, 4…, +614…, 614…) as E.164 (+614XXXXXXXX); None if it isn't one."""
    d = re.sub(r"\D", "", raw or "")
    if re.fullmatch(r"04\d{8}", d):
        return "+61" + d[1:]
    if re.fullmatch(r"4\d{8}", d):
        return "+61" + d
    if re.fullmatch(r"614\d{8}", d):
        return "+" + d
    return None


def normalise_email(raw: str | None) -> str | None:
    e = (raw or "").strip()
    return e.lower() if EMAIL.match(e) and len(e) <= 254 else None


def check_contact(email: str | None, mobile: str | None) -> tuple[str, str]:
    """The email and mobile to verify, normalised; 422 with the field that's wrong."""
    e, m = normalise_email(email), normalise_mobile(mobile)
    if e is None:
        raise ApiError(422, "invalid_email", "Enter an email address like name@example.com.", {"field": "email"})
    if m is None:
        raise ApiError(422, "invalid_mobile", "Enter a mobile number starting with 04.", {"field": "mobile"})
    return e, m


def mask_email(e: str | None) -> str | None:
    if not e or "@" not in e:
        return None
    name, _, domain = e.partition("@")
    return f"{name[:1]}{'•' * max(1, min(len(name) - 1, 6))}@{domain}"


def mask_mobile(m: str | None) -> str | None:
    d = re.sub(r"\D", "", m or "")
    return f"04•• ••• {d[-3:]}" if len(d) >= 3 else None


def code_hash(app_id: str, channel: str, destination: str, code: str) -> str:
    return sha256(f"account:{app_id}:{channel}:{destination}:{code.strip()}")


def check_can_verify(app_status: str) -> None:
    if app_status == "withdrawn":
        raise ApiError(409, "application_locked", "This application has been withdrawn, so you can't verify your details.")


def _recent(record: dict[str, Any], channel: str, now: float) -> list[float]:
    return [t for t in (record.get("sends") or {}).get(channel) or [] if now - t < SEND_WINDOW_S]


def check_send(record: dict[str, Any] | None, channel: str, destination: str, now: float) -> None:
    """Sending limits for one channel: 429 with a Retry-After until another code may be sent."""
    if not record:
        return
    sends = _recent(record, channel, now)
    if len(sends) >= MAX_SENDS_PER_WINDOW:
        retry = int(SEND_WINDOW_S - (now - min(sends))) + 1
        raise ApiError(
            429,
            "too_many_codes",
            "We've sent several codes already. Wait a while, then ask for a new one.",
            {"channel": channel, "retryAfter": retry},
            headers={"Retry-After": str(retry)},
        )
    same = record.get(channel) == destination
    if same and sends and now - max(sends) < RESEND_AFTER_S:
        retry = int(RESEND_AFTER_S - (now - max(sends))) + 1
        raise ApiError(
            429,
            "resend_too_soon",
            f"We've just sent you a code. You can ask for another in {retry} seconds.",
            {"channel": channel, "retryAfter": retry},
            headers={"Retry-After": str(retry)},
        )


def record_send(record: dict[str, Any] | None, app_id: str, channel: str, destination: str, code: str, now: float) -> dict[str, Any]:
    """The record after sending `code` to `destination` (a new code replaces the channel's old one)."""
    r: dict[str, Any] = {"codes": {}, "sends": {}, **(record or {})}
    r["codes"] = {**r["codes"], channel: {"hash": code_hash(app_id, channel, destination, code), "expiresAt": now + CODE_TTL_S}}
    r["sends"] = {**r["sends"], channel: [*_recent(r, channel, now), now]}
    r[channel] = destination
    return r


def sent_view(record: dict[str, Any], channels: list[str], now: float, dev_codes: dict[str, str] | None) -> dict[str, Any]:
    """POST …/account/codes response (AccountCodesSent)."""
    out: dict[str, Any] = {
        "sent": [
            {
                "channel": c,
                "sentTo": mask_email(record.get(c)) if c == "email" else mask_mobile(record.get(c)),
                "expiresInSeconds": int(record["codes"][c]["expiresAt"] - now),
                "resendInSeconds": RESEND_AFTER_S,
            }
            for c in channels
        ],
        "attemptsLeft": MAX_ATTEMPTS,
    }
    if dev_codes is not None:
        out["devCodes"] = dev_codes  # development and the demo only, as the party invite's devCode
    return out


def check_codes(
    record: dict[str, Any] | None, app_id: str, attempts: int, email_code: str, mobile_code: str, now: float
) -> tuple[str, str]:
    """Both codes are right and current. `attempts` counts this try (1 for the first). Returns the verified
    (email, mobile). Wrong: 401 with attemptsLeft; too many tries: 423; expired or never sent: 410."""
    codes = (record or {}).get("codes") or {}
    if not record or any(c not in codes for c in CHANNELS):
        raise ApiError(410, "code_expired", "Your codes have expired. Ask for new codes and try again.")
    if attempts > MAX_ATTEMPTS:
        raise ApiError(
            423, "code_locked", "That code was entered incorrectly too many times. Ask for new codes and try again.", {"attemptsLeft": 0}
        )
    if any(codes[c]["expiresAt"] < now for c in CHANNELS):
        raise ApiError(410, "code_expired", "Your codes have expired. Ask for new codes and try again.")
    wrong = [
        c
        for c, given in (("email", email_code), ("mobile", mobile_code))
        if not secrets.compare_digest(code_hash(app_id, c, record[c], given), codes[c]["hash"])
    ]
    if wrong:
        left = MAX_ATTEMPTS - attempts
        details = {"attemptsLeft": left, "channels": wrong}  # which code was wrong: the screen marks it
        if left:
            raise ApiError(401, "invalid_code", f"That code doesn't match. You have {left} attempt{'s' if left != 1 else ''} left.", details)
        raise ApiError(401, "invalid_code", "That code doesn't match. Ask for new codes and try again.", details)
    return record["email"], record["mobile"]


def status_view(contact: dict[str, Any] | None, verified_at: str | None) -> dict[str, Any]:
    """GET …/account (AccountStatus): whether the email and mobile are verified (masked)."""
    c = contact or {}
    return {
        "verified": bool(verified_at),
        "verifiedAt": verified_at,
        "email": mask_email(c.get("email")),
        "mobile": mask_mobile(c.get("mobile")),
    }
