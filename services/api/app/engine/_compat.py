"""
Extra JavaScript-semantics helpers used by the ported engines (kept out of the
shared js.py so the other ports are unaffected).
"""

from __future__ import annotations

import math
from typing import Any

from .js import NaN, js_str, num_or_nan, to_number

_MISSING = object()


def div(a: Any, b: Any) -> float:
    """JS `a / b` for numbers: x/0 -> ±Infinity, 0/0 -> NaN, NaN propagates."""
    a = num_or_nan(a)
    b = num_or_nan(b)
    if isinstance(a, float) and math.isnan(a) or isinstance(b, float) and math.isnan(b):
        return NaN
    if b == 0:
        if a == 0:
            return NaN
        neg = (a < 0) != (math.copysign(1.0, b) < 0)
        return -math.inf if neg else math.inf
    return a / b


def prop_str(obj: Any, key: str) -> str:
    """`${obj.key}`: a missing key is JS `undefined`, a present None is `null`."""
    if not isinstance(obj, dict):
        return "undefined"
    v = obj.get(key, _MISSING)
    if v is _MISSING:
        return "undefined"
    return js_str(v)


def val_str(v: Any, undefined: bool = False) -> str:
    """`${v}` where None means `undefined` when `undefined=True`, else `null`."""
    if v is None and undefined:
        return "undefined"
    return js_str(v)


def lt(a: Any, b: Any) -> bool:
    """JS `a < b` where None is null (coerces to 0). NaN compares false."""
    a, b = to_number(a), to_number(b)
    return a < b


def gt(a: Any, b: Any) -> bool:
    a, b = to_number(a), to_number(b)
    return a > b


def ge(a: Any, b: Any) -> bool:
    a, b = to_number(a), to_number(b)
    return a >= b


def le(a: Any, b: Any) -> bool:
    a, b = to_number(a), to_number(b)
    return a <= b


# ── undefined-preserving property reads ──────────────────────────────────────
class _Undefined:
    """Marks a value that is JS `undefined` (a property that was never set).

    Built dicts drop such keys via `defined()`, so a later `${obj.key}` sees a
    missing key ("undefined") rather than None ("null"), exactly as JSON
    serialisation of the TypeScript object would.
    """

    __slots__ = ()

    def __repr__(self) -> str:
        return "undefined"

    def __bool__(self) -> bool:
        return False


UNDEFINED: Any = _Undefined()


def pv(obj: Any, key: str) -> Any:
    """obj?.key keeping the null / undefined distinction."""
    if isinstance(obj, dict) and key in obj:
        return obj[key]
    return UNDEFINED


def undef_or(v: Any, alt: Any) -> Any:
    """`v ?? alt` where v may be UNDEFINED."""
    return alt if v is None or v is UNDEFINED else v


def defined(d: dict) -> dict:
    """Drop keys whose value is UNDEFINED (JSON.stringify drops undefined)."""
    return {k: v for k, v in d.items() if v is not UNDEFINED}
