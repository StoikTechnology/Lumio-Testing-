"""
Extra JS-semantics helpers for the Aion mapping / schema / requirement ports.

These cover behaviour that app/engine/js.py does not (or does not exactly):
  * an explicit `undefined` sentinel + JSON round-trip (`clean`)
  * String.prototype.trim / \\s / \\D with the JS (not Python) character classes
  * UTF-16 based `.length`, `s[i]` and `.slice()`
  * parseFloat restricted to ASCII digits (js.parse_float accepts e.g. Arabic-Indic digits)
"""

from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Any

from app.engine.dates import to_iso
from app.engine.js import js_str, parse_float


class _Undefined:
    """JS `undefined` where the source sets a property to it explicitly (dropped by JSON.stringify)."""

    _inst: _Undefined | None = None

    def __new__(cls) -> _Undefined:
        if cls._inst is None:
            cls._inst = super().__new__(cls)
        return cls._inst

    def __repr__(self) -> str:
        return "undefined"

    def __bool__(self) -> bool:
        return False


UNDEF: Any = _Undefined()

# ECMAScript WhiteSpace + LineTerminator (what \s and trim() use).
JS_WS = "\t\n\v\f\r                  　﻿"
WS_CLASS = "[" + re.escape(JS_WS) + "]"
NOT_WS_AT = "[^" + re.escape(JS_WS) + "@]"
_WS_RUN = re.compile(WS_CLASS + "+")
_NON_DIGIT = re.compile(r"[^0-9]")
_MONEY_JUNK = re.compile(r"[$," + re.escape(JS_WS) + "]")
_ASCII_NUM_PREFIX = re.compile(r"^[+-]?(Infinity|([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?)")


def clean(o: Any) -> Any:
    """JSON.parse(JSON.stringify(o)): drops undefined object members (undefined in arrays -> null),
    NaN/Infinity -> null, Dates -> ISO strings, and deep-copies everything."""
    if o is UNDEF:
        return None
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items() if v is not UNDEF}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, float) and not math.isfinite(o):
        return None
    if isinstance(o, datetime):
        return to_iso(o)
    return o


def js_trim(s: str) -> str:
    return s.strip(JS_WS)


def split_ws(s: str) -> list[str]:
    """s.split(/\\s+/)"""
    return _WS_RUN.split(s)


def digits_only(s: str) -> str:
    """s.replace(/\\D/g, '') — ASCII digits only, like JS."""
    return _NON_DIGIT.sub("", s)


def strip_money(s: str) -> str:
    """s.replace(/[$,\\s]/g, '')"""
    return _MONEY_JUNK.sub("", s)


def parse_float_js(s: Any) -> float:
    """parseFloat(s) with JS's ASCII-only digit grammar and JS whitespace skipping."""
    t = s if isinstance(s, str) else js_str(s)
    t = t.lstrip(JS_WS)
    if not _ASCII_NUM_PREFIX.match(t):
        return float("nan")
    return parse_float(t)


# ── UTF-16 string semantics ──────────────────────────────────────────────────
def _u16(s: str) -> bytes:
    return s.encode("utf-16-le", "surrogatepass")


def _from_u16(b: bytes) -> str:
    return b.decode("utf-16-le", "surrogatepass")


def js_len(s: str) -> int:
    return len(_u16(s)) // 2


def js_slice(s: str, start: int, end: int | None = None) -> str:
    b = _u16(s)
    n = len(b) // 2
    st = max(n + start, 0) if start < 0 else min(start, n)
    en = n if end is None else (max(n + end, 0) if end < 0 else min(end, n))
    return _from_u16(b[2 * st: 2 * en]) if en > st else ""


def js_char_at(s: str, i: int) -> str | None:
    """s[i] (a UTF-16 code unit), undefined -> None when out of range."""
    return js_slice(s, i, i + 1) if 0 <= i < js_len(s) else None


# ── property access ──────────────────────────────────────────────────────────
def prop(obj: Any, key: Any, default: Any = None) -> Any:
    """obj?.[key] for a dynamic key (JS coerces the key to a string). Missing -> default."""
    if obj is None:
        return default
    if isinstance(obj, dict):
        k = key if isinstance(key, str) else js_str(key)
        if k in obj:
            return obj[k]
        if key in obj:
            return obj[key]
        return default
    if isinstance(obj, list):
        k = key if isinstance(key, str) else js_str(key)
        if k == "length":
            return len(obj)
        if re.fullmatch(r"0|[1-9][0-9]*", k) and int(k) < len(obj):
            return obj[int(k)]
        return default
    if isinstance(obj, str):
        k = key if isinstance(key, str) else js_str(key)
        if k == "length":
            return js_len(obj)
        if re.fullmatch(r"0|[1-9][0-9]*", k):
            c = js_char_at(obj, int(k))
            return default if c is None else c
        return default
    return default


def strict_eq(a: Any, b: Any) -> bool:
    """a === b for primitives (NaN !== NaN); dicts/lists by identity."""
    if isinstance(a, (dict, list)) or isinstance(b, (dict, list)):
        return a is b
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    return type(a) is type(b) and a == b
