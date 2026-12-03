"""Request dependencies: authentication, rate limiting, idempotent replies."""

from __future__ import annotations

import ipaddress
from datetime import UTC, datetime
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Depends, Header, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import access, cache, staff_oidc
from app.core.access import Staff
from app.core.config import get_settings
from app.core.errors import ApiError
from app.db.models import Application, Party
from app.db.session import get_session

Session = Annotated[AsyncSession, Depends(get_session)]


def client_ip(request: Request) -> str:
    """The client's address, for rate limits.

    Locally: the peer address. Never read X-Forwarded-For here, so a client can't pick its own
    rate-limit bucket by sending the header. Deployed (CLIENT_IP_HEADER, e.g. cloudfront-viewer-address):
    the edge's own header, which CloudFront overwrites; OriginVerify guarantees the request came through
    CloudFront, so the value can be trusted. CloudFront writes "address:port" ("203.0.113.7:4312",
    "2001:db8::1:443"), so the last colon always starts the port."""
    header = get_settings().client_ip_header
    if header != "peer":
        raw = (request.headers.get(header) or "").strip()
        if raw and header == "cloudfront-viewer-address":
            return raw.rsplit(":", 1)[0].strip("[]")[:64]
        if raw:
            return raw[:64]
    return request.client.host if request.client else "unknown"


def rate_limit(bucket: str, setting: str):
    async def dep(request: Request) -> None:
        allowed, retry = await cache.hit(f"{bucket}:{client_ip(request)}", getattr(get_settings(), setting))
        if not allowed:
            raise ApiError(429, "rate_limited", "We're getting a lot of requests right now. Try again in a few seconds.", headers={"Retry-After": str(retry)})

    return Depends(dep)


__all__ = ["ApplicantApp", "PartyDep", "PartyLink", "Session", "Staff", "StaffDep", "rate_limit", "remember", "replay"]


async def applicant_app(app_id: str, session: Session, authorization: Annotated[str | None, Header()] = None) -> Application:
    """The application, authenticated with its resume token (Authorization: Bearer <resumeToken>)."""
    app = await session.get(Application, app_id)
    access.check_application(app, authorization)
    assert app is not None
    return app


ApplicantApp = Annotated[Application, Depends(applicant_app)]


async def party_link(session: Session, x_party_token: Annotated[str | None, Header()] = None) -> Party:
    """The party a link belongs to (X-Party-Token) — first factor only (code-entry screen)."""
    token_hash = access.check_party_token(x_party_token)
    p = (await session.execute(select(Party).where(Party.token_hash == token_hash))).scalar_one_or_none()
    access.check_party_link(p, datetime.now(UTC))
    assert p is not None
    return p


PartyLink = Annotated[Party, Depends(party_link)]


async def party(p: PartyLink, x_portal_session: Annotated[str | None, Header()] = None) -> Party:
    """A director / joint applicant with both factors: link token + verified-code session (X-Portal-Session)."""
    access.check_portal_session(p, x_portal_session, datetime.now(UTC))
    return p


PartyDep = Annotated[Party, Depends(party)]


@lru_cache(maxsize=8)
def _networks(cidrs: str) -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    return tuple(ipaddress.ip_network(c.strip(), strict=False) for c in cidrs.split(",") if c.strip())


def _staff_network_ok(request: Request) -> bool:
    nets = _networks(get_settings().staff_allowed_cidrs)
    if not nets:
        return True
    try:
        ip = ipaddress.ip_address(client_ip(request))
    except ValueError:
        return False
    return any(ip in n for n in nets)


async def staff(request: Request, authorization: Annotated[str | None, Header()] = None) -> Staff:
    s = get_settings()
    if not _staff_network_ok(request):
        raise ApiError(403, "forbidden", "The staff workspace is only available from the office network or VPN.")
    if s.staff_oidc_issuer:
        # Deployed: the staff member's ID token from the identity provider (Cognito, with MFA), never a static token.
        return await staff_oidc.verify(authorization)
    return access.check_staff(access.staff_directory(s.staff_tokens), authorization)


StaffDep = Annotated[Staff, Depends(staff)]


# ── idempotent replies (Idempotency-Key header) ─────────────────────────────
async def replay(scope: str, key: str | None) -> JSONResponse | None:
    if not key:
        return None
    hit = await cache.get_json(f"idem:{scope}:{key}")
    if hit is None:
        return None
    return JSONResponse(hit["body"], status_code=hit["status"], headers={"Idempotent-Replay": "true"})


async def remember(scope: str, key: str | None, status: int, body: Any) -> JSONResponse:
    if key:
        await cache.set_json(f"idem:{scope}:{key}", {"status": status, "body": body}, 24 * 3600)
    return JSONResponse(body, status_code=status)
