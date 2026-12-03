"""Staff sign-in with OIDC ID tokens (the Cognito user pool in infra/aws, or any OIDC provider).

The staff build signs in with the provider (hosted UI, MFA required) and sends the ID token as
`Authorization: Bearer <jwt>`. Here the token is checked: RS256 signature against the issuer's published
keys (JWKS, cached), issuer, audience (the app client id), expiry, and for Cognito `token_use == "id"`.
The role comes from group membership (STAFF_OIDC_ROLE_GROUPS); a user in no Lumio group is refused.
"""

from __future__ import annotations

import asyncio
import time
from functools import lru_cache
from typing import Any

import jwt

from app.core.access import Staff, bearer
from app.core.config import get_settings
from app.core.errors import ApiError

_RANK = {"broker": 1, "manager": 2, "admin": 3}
LEEWAY_S = 30


@lru_cache(maxsize=4)
def _jwks(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer.rstrip('/')}/.well-known/jwks.json", cache_keys=True, lifespan=3600, timeout=5)


REFRESH_AFTER_UNKNOWN_KID_S = 300
_last_refresh: dict[str, float] = {}


def signing_key(issuer: str, token: str) -> jwt.PyJWK:
    """The issuer's key for this token. An unknown key id refetches the key set at most once every five
    minutes, so forged tokens with made up key ids can't make the API call the provider on every request."""
    kid = jwt.get_unverified_header(token).get("kid")
    if not kid:
        raise jwt.InvalidTokenError("no key id")
    client = _jwks(issuer)
    for key in client.get_signing_keys():
        if key.key_id == kid:
            return key
    now = time.monotonic()
    if now - _last_refresh.get(issuer, float("-inf")) < REFRESH_AFTER_UNKNOWN_KID_S:
        raise jwt.InvalidTokenError("unknown key id")
    _last_refresh[issuer] = now
    for key in client.get_signing_keys(refresh=True):
        if key.key_id == kid:
            return key
    raise jwt.InvalidTokenError("unknown key id")


def role_for(groups: Any, mapping: str) -> str | None:
    """The highest role whose group the user is in ("broker:lumio-broker,manager:lumio-manager,…")."""
    held = set(groups) if isinstance(groups, list) else set()
    roles = [role for role, _, group in (entry.strip().partition(":") for entry in mapping.split(",")) if group and group in held]
    roles = [r for r in roles if r in _RANK]
    return max(roles, key=_RANK.__getitem__, default=None)


def decode(token: str, *, key: Any, issuer: str, audience: str) -> dict[str, Any]:
    claims = jwt.decode(
        token, key=key, algorithms=["RS256"], audience=audience, issuer=issuer.rstrip("/"), leeway=LEEWAY_S,
        options={"require": ["exp", "iat", "iss", "aud", "sub"]},
    )
    if claims.get("token_use", "id") != "id":
        raise jwt.InvalidTokenError("not an ID token")
    return claims


async def verify(authorization: str | None) -> Staff:
    s = get_settings()
    token = bearer(authorization)
    if not token:
        raise ApiError(401, "unauthorized", "Staff credentials required")
    try:
        key = await asyncio.to_thread(signing_key, s.staff_oidc_issuer, token)
        claims = decode(token, key=key.key, issuer=s.staff_oidc_issuer, audience=s.staff_oidc_audience)
    except (jwt.PyJWTError, jwt.PyJWKClientError) as e:
        raise ApiError(401, "unauthorized", "Your sign in has expired. Sign in again.") from e
    role = role_for(claims.get(s.staff_oidc_groups_claim), s.staff_oidc_role_groups)
    if role is None:
        raise ApiError(403, "forbidden", "Your account doesn't have access to the Lumio workspace. Ask an administrator.")
    name = claims.get("name") or claims.get("email") or claims["sub"]
    return Staff(name=str(name)[:120], role=role)
