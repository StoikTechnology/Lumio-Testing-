"""Engine results → JSON-safe values (what JSON.stringify would produce in the browser)."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any

from .dates import to_iso


def to_jsonable(v: Any) -> Any:
    if isinstance(v, datetime):
        return to_iso(v)
    if isinstance(v, float):
        return v if math.isfinite(v) else None
    if isinstance(v, dict):
        return {str(k): to_jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set, frozenset)):
        return [to_jsonable(x) for x in v]
    if hasattr(v, "pattern"):  # compiled regex (never part of a result, but be safe)
        return v.pattern
    return v
