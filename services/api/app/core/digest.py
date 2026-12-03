"""Hashing helpers with no third-party dependencies (shared by app.core.security, the pure
journey rules and the in-browser demo runtime)."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any


def sha256(s: str | bytes) -> str:
    return hashlib.sha256(s.encode() if isinstance(s, str) else s).hexdigest()


def canonical(value: Any) -> str:
    """Stable JSON for hashing (sorted keys, no whitespace)."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)


def token_matches(presented: str | None, stored_hash: str | None) -> bool:
    if not presented or not stored_hash:
        return False
    return hmac.compare_digest(sha256(presented), stored_hash)
