"""js.py must match real JavaScript (fixture from apps/web/scripts/parity/js-semantics.mjs)."""
import json
import math
from pathlib import Path

from app.engine.js import js_round, js_str, parse_float, to_fixed, to_number

FIX = json.loads((Path(__file__).resolve().parents[4] / "contracts/fixtures/js-semantics.json").read_text())


def dec(v):
    if v == "NaN":
        return math.nan
    if v == "Infinity":
        return math.inf
    if v == "-Infinity":
        return -math.inf
    if v == "-0":
        return -0.0
    return v


def same(a, b):
    a, b = dec(a), dec(b)
    if isinstance(a, float) and math.isnan(a):
        return isinstance(b, float) and math.isnan(b)
    return a == b


def test_round():
    bad = [(x, e, js_round(dec(x))) for x, e in FIX["round"] if not same(js_round(dec(x)), e)]
    assert not bad, bad[:10]


def test_to_fixed():
    bad = [(x, d, e, to_fixed(dec(x), d)) for x, d, e in FIX["fixed"] if to_fixed(dec(x), d) != e]
    assert not bad, bad[:10]


def test_string():
    bad = [(x, e, js_str(dec(x))) for x, e in FIX["str"] if js_str(dec(x)) != e]
    assert not bad, bad[:10]


def test_number_and_parse_float():
    bad = [(s, e, to_number(s)) for s, e in FIX["number"] if not same(to_number(s), e)]
    bad += [(s, e, parse_float(s)) for s, e in FIX["parseFloat"] if not same(parse_float(s), e)]
    assert not bad, bad
