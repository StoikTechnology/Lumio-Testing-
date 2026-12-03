"""Encryption at rest, tokens and hashing."""

from __future__ import annotations

import base64
import json
import os
import secrets
from functools import lru_cache
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import get_settings
from .digest import canonical, sha256, token_matches

__all__ = ["canonical", "new_id", "new_token", "open_sealed", "seal", "sha256", "token_matches"]


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


@lru_cache
def _keys() -> tuple[str, dict[str, AESGCM]]:
    raw = get_settings().data_keys.strip()
    if not raw:
        if get_settings().is_production:
            raise RuntimeError("DATA_KEYS is required in production")
        # Development: a per-process key — sealed data is unreadable after restart.
        raw = f"dev:{secrets.token_hex(32)}"
    keys: dict[str, AESGCM] = {}
    first = ""
    for part in raw.split(","):
        kid, _, hexkey = part.strip().partition(":")
        key = bytes.fromhex(hexkey)
        if len(key) != 32:
            raise RuntimeError(f"DATA_KEYS entry {kid!r} must be 32 bytes (64 hex chars)")
        keys[kid] = AESGCM(key)
        first = first or kid
    return first, keys


def seal(value: Any, aad: str = "") -> str:
    """JSON value → 'v2.<kid>.<nonce>.<ciphertext+tag>' (AES-256-GCM, optional associated data)."""
    kid, keys = _keys()
    nonce = os.urandom(12)
    ct = keys[kid].encrypt(nonce, json.dumps(value, separators=(",", ":"), default=str).encode(), aad.encode() or None)
    return f"v2.{kid}.{_b64(nonce)}.{_b64(ct)}"


def open_sealed(sealed: str, aad: str = "") -> Any:
    v, kid, nonce, ct = sealed.split(".")
    if v != "v2":
        raise ValueError("Unknown ciphertext version")
    _, keys = _keys()
    if kid not in keys:
        raise ValueError(f"Data key {kid!r} not configured")
    return json.loads(keys[kid].decrypt(_unb64(nonce), _unb64(ct), aad.encode() or None))


def new_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(9)}"
