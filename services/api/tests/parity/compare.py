"""
Deep comparison of a Python engine result with the TypeScript fixture.

Rules (JSON-level equivalence, as the browser would see the API response):
  * a missing key and a null value are equivalent (JS drops `undefined`)
  * NaN / Infinity serialise to null
  * numbers compare with a tiny tolerance (float summation order); ints == floats
  * datetimes are compared as JS Date.toISOString() strings
  * strings, booleans and list lengths must match exactly
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any

from app.engine.dates import to_iso

REL, ABS = 1e-9, 1e-7


def jsonable(v: Any) -> Any:
    if isinstance(v, datetime):
        return to_iso(v)
    if isinstance(v, float) and not math.isfinite(v):
        return None
    if isinstance(v, dict):
        return {str(k): jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [jsonable(x) for x in v]
    if isinstance(v, (set, frozenset)):
        return [jsonable(x) for x in v]
    return v


def diff(expected: Any, actual: Any, path: str = "$", out: list[str] | None = None, limit: int = 25) -> list[str]:
    out = [] if out is None else out
    if len(out) >= limit:
        return out
    e, a = expected, jsonable(actual)
    if isinstance(e, dict) and isinstance(a, dict):
        for k in list(e.keys()) + [k for k in a.keys() if k not in e]:
            diff(e.get(k), a.get(k), f"{path}.{k}", out, limit)
        return out
    if isinstance(e, list) and isinstance(a, list):
        if len(e) != len(a):
            out.append(f"{path}: length {len(e)} (ts) != {len(a)} (py)")
            return out
        for i, (x, y) in enumerate(zip(e, a, strict=True)):
            diff(x, y, f"{path}[{i}]", out, limit)
        return out
    if isinstance(e, bool) or isinstance(a, bool):
        if e is not a and e != a or type(e) is not type(a) and (e is not None or a is not None):
            out.append(f"{path}: {e!r} (ts) != {a!r} (py)")
        return out
    if isinstance(e, (int, float)) and isinstance(a, (int, float)):
        if not math.isclose(e, a, rel_tol=REL, abs_tol=ABS):
            out.append(f"{path}: {e!r} (ts) != {a!r} (py)")
        return out
    if e != a:
        out.append(f"{path}: {short(e)} (ts) != {short(a)} (py)")
    return out


def short(v: Any) -> str:
    s = repr(v)
    return s if len(s) < 160 else s[:157] + "..."


def assert_same(expected: Any, actual: Any, what: str) -> None:
    d = diff(expected, actual)
    assert not d, f"{what}: {len(d)}+ differences\n  " + "\n  ".join(d)
