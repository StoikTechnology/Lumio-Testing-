"""
JavaScript semantics the engines rely on.

The Python engines (the only engines; the browser copy was retired) were ported
from the v1.0.0 JavaScript engines and must keep producing the same numbers and
strings as the frozen outputs in contracts/fixtures. JavaScript
differs from Python in ways that silently change results, so ported code uses
these helpers instead of the Python built-ins wherever the JS source relied on
JS behaviour:

    Math.round(x)           -> js_round(x)        (half rounds UP, also for negatives)
    x.toFixed(d)            -> to_fixed(x, d)     (exact binary value, half up)
    String(x), `${x}`       -> js_str(x)          (5.0 -> "5", NaN -> "NaN")
    if (x) / !x / a || b    -> truthy(x), js_or() ([] and {} are TRUTHY in JS)
    a ?? b                  -> nullish(a, b)
    Number(x), +x           -> to_number(x)
    parseFloat / parseInt   -> parse_float / parse_int
    Object.keys/values      -> js_keys / js_values (integer-like keys first)
    arr.sort(cmp)           -> js_sorted(arr, cmp)
    Math.min/max(...xs)     -> js_min / js_max    (empty -> +/-Infinity, NaN wins)

`None` stands for both null and undefined. Where the JS source treats them
differently in arithmetic (null + 1 = 1, undefined + 1 = NaN) the port handles
it explicitly at that call site.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Iterable
from decimal import ROUND_HALF_UP, Decimal
from functools import cmp_to_key
from typing import Any

NaN = float("nan")
INF = float("inf")

_INT_KEY = re.compile(r"^(0|[1-9][0-9]*)$")

# JS StrWhiteSpaceChar: what String.prototype.trim / Number() / parseFloat() skip.
JS_WS = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"


def js_trim(s: str) -> str:
    return s.strip(JS_WS)


# ── numbers ──────────────────────────────────────────────────────────────────
def is_nan(x: Any) -> bool:
    return isinstance(x, float) and math.isnan(x)


def is_finite(x: Any) -> bool:
    """Number.isFinite: true only for real, finite numbers (no coercion)."""
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def js_round(x: Any) -> float:
    """Math.round: nearest integer, halves round towards +Infinity (-2.5 -> -2)."""
    x = to_number(x)
    if not math.isfinite(x):
        return x
    f = math.floor(x)
    r = f + 1 if x - f >= 0.5 else f
    return int(r)


def to_fixed(x: Any, digits: int = 0) -> str:
    """Number.prototype.toFixed — rounds the exact binary value half up."""
    x = to_number(x)
    if math.isnan(x):
        return "NaN"
    if math.isinf(x):
        return "Infinity" if x > 0 else "-Infinity"
    if abs(x) >= 1e21:
        return js_str(x)
    q = Decimal(1).scaleb(-digits)
    d = Decimal(x).quantize(q, rounding=ROUND_HALF_UP)
    s = format(d, "f")
    # JS keeps the sign of a negative number that rounds to zero ("-0.0"), but not of -0 itself.
    if x == 0 and s.startswith("-"):
        s = s[1:]
    return s


def js_str(x: Any) -> str:
    """String(x) / template-literal interpolation."""
    if x is None:
        return "null"
    if x is True:
        return "true"
    if x is False:
        return "false"
    if isinstance(x, int):
        return str(x)
    if isinstance(x, float):
        if math.isnan(x):
            return "NaN"
        if math.isinf(x):
            return "Infinity" if x > 0 else "-Infinity"
        if x == 0:
            return "0"
        if x.is_integer() and abs(x) < 1e21:
            return str(int(x))
        r = repr(x)
        if "e" in r:
            mant, exp = r.split("e")
            e = int(exp)
            if -7 < e < 21:
                return format(Decimal(r), "f")
            mant = mant.rstrip("0").rstrip(".") if "." in mant else mant
            return f"{mant}e{'+' if e > 0 else '-'}{abs(e)}"
        return r
    if isinstance(x, list):
        return ",".join("" if v is None else js_str(v) for v in x)
    if isinstance(x, dict):
        return "[object Object]"
    return str(x)


def to_number(x: Any) -> float:
    """Number(x) / unary +x."""
    if x is None:
        return 0  # Number(null) === 0  (Number(undefined) is NaN — handle at call site)
    if isinstance(x, bool):
        return 1 if x else 0
    if isinstance(x, (int, float)):
        return x
    if isinstance(x, str):
        s = js_trim(x)
        if s == "":
            return 0
        try:
            for prefix, base in (("0x", 16), ("0o", 8), ("0b", 2)):
                if s[:2].lower() == prefix:
                    digits = s[2:]
                    ok = {16: "0123456789abcdefABCDEF", 8: "01234567", 2: "01"}[base]
                    return int(digits, base) if digits and all(c in ok for c in digits) else NaN
            if re.fullmatch(r"[+-]?(Infinity)", s):
                return INF if not s.startswith("-") else -INF
            if re.fullmatch(r"[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?", s):
                v = float(s)
                return int(v) if v.is_integer() and abs(v) < 2**53 and "e" not in s.lower() and "." not in s else v
        except ValueError:
            pass
        return NaN
    if isinstance(x, list):
        if not x:
            return 0
        if len(x) == 1:
            return to_number(x[0])
        return NaN
    return NaN


_FLOAT_PREFIX = re.compile(r"^[+-]?(Infinity|([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?)")


def parse_float(x: Any) -> float:
    """parseFloat: longest numeric prefix of String(x), else NaN."""
    s = js_str(x) if not isinstance(x, str) else x
    m = _FLOAT_PREFIX.match(s.lstrip(JS_WS))
    if not m:
        return NaN
    t = m.group(0)
    if "Infinity" in t:
        return -INF if t.startswith("-") else INF
    v = float(t)
    return int(v) if v.is_integer() and abs(v) < 2**53 and "." not in t and "e" not in t.lower() else v


def parse_int(x: Any, radix: int = 10) -> float:
    s = (js_str(x) if not isinstance(x, str) else x).lstrip(JS_WS)
    m = re.match(r"^[+-]?[0-9]+", s) if radix == 10 else None
    return int(m.group(0)) if m else NaN


def num_or_nan(x: Any) -> float:
    """Arithmetic on a value that may be JS `undefined`: undefined -> NaN."""
    return NaN if x is None else to_number(x)


def plus(a: Any, b: Any) -> Any:
    """JS `a + b` for the mixed cases the engines hit (string concat or null-as-0)."""
    if isinstance(a, str) or isinstance(b, str):
        return (a if isinstance(a, str) else js_str(a)) + (b if isinstance(b, str) else js_str(b))
    return to_number(a) + to_number(b)


# ── truthiness & nullish ─────────────────────────────────────────────────────
def truthy(x: Any) -> bool:
    """JS truthiness: only false, 0, -0, NaN, '', null/undefined are falsy."""
    if x is None or x is False:
        return False
    if isinstance(x, (int, float)) and not isinstance(x, bool):
        return not (x == 0 or math.isnan(x))
    if isinstance(x, str):
        return x != ""
    return True  # [] {} objects are truthy


def js_or(*vals: Any) -> Any:
    """a || b || c — first truthy value, else the last value."""
    for v in vals[:-1]:
        if truthy(v):
            return v
    return vals[-1] if vals else None


def js_and(*vals: Any) -> Any:
    """a && b && c — first falsy value, else the last value."""
    for v in vals[:-1]:
        if not truthy(v):
            return v
    return vals[-1] if vals else None


def nullish(*vals: Any) -> Any:
    """a ?? b ?? c — first value that is not null/undefined."""
    for v in vals[:-1]:
        if v is not None:
            return v
    return vals[-1] if vals else None


def get(obj: Any, *path: Any, default: Any = None) -> Any:
    """Optional chaining obj?.a?.[0]?.b — a missing key or None short-circuits to `default`."""
    cur = obj
    for p in path:
        if cur is None:
            return default
        if isinstance(cur, dict):
            if p in cur:
                cur = cur[p]
            elif isinstance(p, int) and str(p) in cur:
                cur = cur[str(p)]
            elif isinstance(p, str) and _INT_KEY.match(p) and int(p) in cur:
                cur = cur[int(p)]
            else:
                cur = None
        elif isinstance(cur, list) and isinstance(p, int):
            cur = cur[p] if 0 <= p < len(cur) else None
        elif isinstance(cur, str) and p == "length":
            cur = len(cur)
        elif isinstance(cur, list) and p == "length":
            cur = len(cur)
        else:
            cur = None
    return default if cur is None else cur


# ── objects & arrays ─────────────────────────────────────────────────────────
def js_keys(obj: dict | None) -> list[str]:
    """Object.keys order: integer-like keys ascending, then insertion order."""
    if not obj:
        return []
    keys = [str(k) for k in obj.keys()]
    ints = sorted((k for k in keys if _INT_KEY.match(k) and int(k) < 2**32 - 1), key=int)
    rest = [k for k in keys if not (_INT_KEY.match(k) and int(k) < 2**32 - 1)]
    return ints + rest


def _lookup(obj: dict, k: str) -> Any:
    if k in obj:
        return obj[k]
    return obj.get(int(k)) if _INT_KEY.match(k) else None


def js_values(obj: dict | None) -> list[Any]:
    return [_lookup(obj, k) for k in js_keys(obj)] if obj else []


def js_entries(obj: dict | None) -> list[tuple[str, Any]]:
    return [(k, _lookup(obj, k)) for k in js_keys(obj)] if obj else []


def js_sorted(items: Iterable[Any], cmp: Callable[[Any, Any], Any] | None = None) -> list[Any]:
    """Array.prototype.sort (stable). Comparator may return any number, NaN or bool."""
    items = list(items)
    if cmp is None:
        # Default JS sort compares String(x); undefined goes last.
        return sorted(items, key=lambda v: (v is None, js_str(v)))

    def c(a: Any, b: Any) -> int:
        r = cmp(a, b)
        if isinstance(r, bool):
            r = int(r)
        r = to_number(r)
        if math.isnan(r) or r == 0:
            return 0
        return 1 if r > 0 else -1

    return sorted(items, key=cmp_to_key(c))


def js_min(*xs: Any) -> float:
    vals = [to_number(x) for x in (xs[0] if len(xs) == 1 and isinstance(xs[0], (list, tuple)) else xs)]
    if not vals:
        return INF
    if any(math.isnan(v) for v in vals if isinstance(v, float)):
        return NaN
    return min(vals)


def js_max(*xs: Any) -> float:
    vals = [to_number(x) for x in (xs[0] if len(xs) == 1 and isinstance(xs[0], (list, tuple)) else xs)]
    if not vals:
        return -INF
    if any(math.isnan(v) for v in vals if isinstance(v, float)):
        return NaN
    return max(vals)


def unique(items: Iterable[Any]) -> list[Any]:
    """[...new Set(items)] preserving first-occurrence order (SameValueZero)."""
    out: list[Any] = []
    for v in items:
        if not any(same_value_zero(v, o) for o in out):
            out.append(v)
    return out


def same_value_zero(a: Any, b: Any) -> bool:
    """SameValueZero (used by includes / Set): numbers by value (NaN equals NaN),
    primitives by value, objects (dict/list) by identity."""
    if isinstance(a, (dict, list)) or isinstance(b, (dict, list)):
        return a is b
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b or (is_nan(a) and is_nan(b))
    return type(a) is type(b) and a == b


def includes(container: Any, value: Any) -> bool:
    """arr.includes(v) / str.includes(v)."""
    if container is None:
        return False
    if isinstance(container, str):
        return isinstance(value, str) and value in container
    return any(same_value_zero(v, value) for v in container)


def index_of(container: list[Any], value: Any) -> int:
    for i, v in enumerate(container):
        if same_value_zero(v, value) and not is_nan(v):
            return i
    return -1


def find(items: Iterable[Any] | None, pred: Callable[[Any], Any]) -> Any:
    for v in items or []:
        if truthy(pred(v)):
            return v
    return None


def find_index(items: list[Any] | None, pred: Callable[[Any], Any]) -> int:
    for i, v in enumerate(items or []):
        if truthy(pred(v)):
            return i
    return -1


# ── strings ──────────────────────────────────────────────────────────────────
def pad_start(s: Any, width: int, fill: str = " ") -> str:
    s = js_str(s) if not isinstance(s, str) else s
    return s if len(s) >= width else (fill * width)[: width - len(s)] + s


def capitalize_first(s: str) -> str:
    """s.charAt(0).toUpperCase() + s.slice(1)"""
    return s[:1].upper() + s[1:] if s else ""


# ── formatting used in engine copy ───────────────────────────────────────────
def locale_en_au(n: float) -> str:
    """(integer).toLocaleString('en-AU') — thousands separators, no decimals."""
    if not math.isfinite(n):
        return "NaN" if math.isnan(n) else ("∞" if n > 0 else "-∞")
    return f"{int(n):,}"
