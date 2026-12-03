"""Customer dashboard accounts (members).

Sign up: at the end of the journey, the application's own resume token proves who's asking, and the
email and mobile already verified on Create account become the member's contact. No password exists.
Sign in later: a six digit code to the verified email or mobile (10 minutes, 5 attempts), then a
session token (opaque, 256 bits, only its SHA-256 stored, MEMBER_SESSION_HOURS, revocable).

Lookups by email or mobile use keyed hashes (HMAC-SHA256 with LOOKUP_KEY), so the members table never
holds a contact detail in the clear and a stolen copy can't be searched for a known address. Answers
never reveal whether an account exists.
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from typing import Any

import orjson
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import new_id, new_token, open_sealed, seal, sha256
from app.db.models import Application, Member, MemberSession
from app.services import account_rules, notify
from app.services.audit import audit

CODE_TTL_S = 600
MAX_ATTEMPTS = 5
RESEND_AFTER_S = 30
# Per account address, whatever the caller's IP: guesses and codes sent in a rolling hour.
GUESS_WINDOW_S = 3600
MAX_CODES_PER_HOUR = 6


def lookup_hash(kind: str, value: str) -> str:
    key = get_settings().lookup_key_bytes()
    return hmac.new(key, f"{kind}:{value}".encode(), hashlib.sha256).hexdigest()


def _normal(destination: str) -> tuple[str, str]:
    """('email', 'a@b.com') or ('mobile', '+614…'); refuses anything else."""
    d = destination.strip()
    if "@" in d:
        email = d.lower()
        if not account_rules.EMAIL.match(email) or len(email) > 254:
            raise ApiError(422, "invalid_destination", "Enter the email address or mobile number on your account.")
        return "email", email
    mobile = account_rules.normalise_mobile(d)
    if not mobile:
        raise ApiError(422, "invalid_destination", "Enter the email address or mobile number on your account.")
    return "mobile", mobile


def contact(member: Member) -> dict[str, Any]:
    return open_sealed(member.contact_sealed, aad=member.id)


def mask(kind: str, value: str) -> str:
    if kind == "email":
        name, _, domain = value.partition("@")
        return f"{name[:1]}{'•' * max(1, len(name) - 1)}@{domain}"
    return f"{'•' * (len(value) - 3)}{value[-3:]}"


# ── sign up from a verified application ─────────────────────────────────────────
async def sign_up(session: AsyncSession, app: Application) -> tuple[Member, str]:
    if not app.contact_sealed or not app.contact_verified_at:
        raise ApiError(409, "contact_not_verified", "Verify your email and mobile first, then create your account.")
    c = open_sealed(app.contact_sealed, aad=app.id)
    email, mobile = str(c["email"]).lower(), c["mobile"]
    eh, mh = lookup_hash("email", email), lookup_hash("mobile", mobile)
    member = app.member_id and await session.get(Member, app.member_id)
    if not member:
        member = (await session.execute(select(Member).where((Member.email_hash == eh) | (Member.mobile_hash == mh)))).scalars().first()
    if member is None:
        member = Member(id=new_id("mem"), email_hash=eh, mobile_hash=mh, contact_sealed="")
        member.contact_sealed = seal({"email": email, "mobile": mobile}, aad=member.id)
        session.add(member)
        await session.flush()
        audit(session, app_id=app.id, actor="applicant", action="member.created", ref=member.id)
    elif member.email_hash != eh or member.mobile_hash != mh:
        # The same person with a changed email or mobile: the newest verified contact wins.
        member.email_hash, member.mobile_hash = eh, mh
        member.contact_sealed = seal({"email": email, "mobile": mobile}, aad=member.id)
    app.member_id = member.id
    audit(session, app_id=app.id, actor="applicant", action="member.linked", ref=member.id)
    return member, await _new_session(session, member)


# ── sign in with a code ──────────────────────────────────────────────────────
def _code_key(dest_hash: str) -> str:
    return f"member-code:{dest_hash}"


async def send_code(session: AsyncSession, destination: str) -> dict[str, Any]:
    """Always answers the same way, whether or not the account exists."""
    kind, value = _normal(destination)
    h = lookup_hash(kind, value)
    out: dict[str, Any] = {"sent": True, "channel": kind, "to": mask(kind, value), "expiresIn": CODE_TTL_S}
    column = Member.email_hash if kind == "email" else Member.mobile_hash
    member = (await session.execute(select(Member).where(column == h, Member.status == "active"))).scalar_one_or_none()
    if member is None:
        return out
    try:
        if not await cache.redis().set(f"member-code-wait:{h}", b"1", nx=True, ex=RESEND_AFTER_S):
            return out  # a code went out moments ago; the same answer, no new message
        sends = await cache.redis().incr(f"member-code-sends:{h}")
        if sends == 1:
            await cache.redis().expire(f"member-code-sends:{h}", GUESS_WINDOW_S)
        if sends > MAX_CODES_PER_HOUR:
            return out  # the same answer; no more messages to this address this hour
        code = account_rules.new_code()
        record = {"memberId": member.id, "codeHash": sha256(code.encode()), "attempts": 0}
        await cache.redis().set(_code_key(h), orjson.dumps(record), ex=CODE_TTL_S)
    except RedisError as e:
        raise ApiError(503, "unavailable", "We can't send a code right now. Try again in a minute.") from e
    if kind == "email":
        await notify.notifier().email(to=value, subject="Your Lumio Finance sign in code", body=_message(code))
    else:
        await notify.notifier().sms(to=value, body=_message(code))
    if not get_settings().is_deployed and get_settings().environment in ("development", "test"):
        out["devCode"] = code
    return out


def _message(code: str) -> str:
    return f"Your Lumio Finance sign in code is {code}. It expires in 10 minutes. If you didn't ask for it, you can ignore this message."


async def verify_code(session: AsyncSession, destination: str, code: str) -> tuple[Member, str]:
    kind, value = _normal(destination)
    h = lookup_hash(kind, value)
    wrong = ApiError(401, "invalid_code", "That code isn't right, or it has expired. Check it, or ask for a new one.")
    guesses_key = f"member-code-guesses:{h}"
    try:
        # Count the guess before comparing, atomically, so parallel requests (from any number of addresses)
        # can't share one attempt. Five guesses an hour for each account address.
        guesses = await cache.redis().incr(guesses_key)
        if guesses == 1:
            await cache.redis().expire(guesses_key, GUESS_WINDOW_S)
        if guesses > MAX_ATTEMPTS:
            await cache.redis().delete(_code_key(h))
            raise ApiError(429, "too_many_attempts", "Too many wrong codes. Wait an hour, then ask for a new one.")
        raw = await cache.redis().get(_code_key(h))
        record = orjson.loads(raw) if raw else None
        if record is None or not hmac.compare_digest(record["codeHash"], sha256(code.strip().encode())):
            raise wrong
        # Single use: only the request that removes the code signs in.
        if not await cache.redis().delete(_code_key(h)):
            raise wrong
        await cache.redis().delete(guesses_key)
    except RedisError as e:
        raise ApiError(503, "unavailable", "We can't check codes right now. Try again in a minute.") from e
    member = await session.get(Member, record["memberId"])
    if member is None or member.status != "active":
        raise wrong
    return member, await _new_session(session, member)


# ── sessions ─────────────────────────────────────────────────────────────────
async def _new_session(session: AsyncSession, member: Member) -> str:
    token = new_token(32)
    now = datetime.now(UTC)
    session.add(MemberSession(id=new_id("ms"), member_id=member.id, token_hash=sha256(token.encode()),
                              expires_at=now + timedelta(hours=get_settings().member_session_hours)))
    member.last_sign_in_at = now
    return token


async def from_token(session: AsyncSession, token: str | None) -> tuple[Member, MemberSession]:
    unauthorised = ApiError(401, "unauthorized", "Sign in to continue.")
    if not token or len(token) > 128:
        raise unauthorised
    row = (await session.execute(select(MemberSession).where(MemberSession.token_hash == sha256(token.encode())))).scalar_one_or_none()
    now = datetime.now(UTC)
    if row is None or row.revoked_at is not None or row.expires_at <= now:
        raise unauthorised
    member = await session.get(Member, row.member_id)
    if member is None or member.status != "active":
        raise unauthorised
    return member, row


async def sign_out(session: AsyncSession, row: MemberSession) -> None:
    row.revoked_at = datetime.now(UTC)


# ── what the dashboard shows ─────────────────────────────────────────────────────
async def applications(session: AsyncSession, member: Member) -> list[Application]:
    rows = await session.execute(select(Application).where(Application.member_id == member.id).order_by(Application.created_at.desc()))
    return list(rows.scalars().all())


def application_summary(app: Application) -> dict[str, Any]:
    """Status only: no assessment detail beyond what the customer already saw (customer_view rules)."""
    summary = app.assessment_summary or {}
    return {
        "applicationId": app.id,
        "status": app.status,
        "stage": app.stage,
        "product": app.product,
        "loanUse": app.loan_use,
        "currentScreen": app.current_screen,
        "selectedLenderId": app.selected_lender_id,
        "submittedAt": app.submitted_at.isoformat() if app.submitted_at else None,
        "createdAt": app.created_at.isoformat() if app.created_at else None,
        "loanAmount": summary.get("loanAmount"),
    }


def journey_state(app: Application) -> dict[str, Any]:
    """The answers the customer entered (their own data), for the dashboard's views of their application."""
    return open_sealed(app.state_sealed, aad=app.id) if app.state_sealed else {}
