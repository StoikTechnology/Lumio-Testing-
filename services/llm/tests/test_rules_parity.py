"""The rules parser must match the frozen v1.0.0 outputs (contracts/fixtures/payslips.json) exactly."""

import json
import math
from pathlib import Path

import pytest

from app.extract.rules import parse_payslip_text

CASES = json.loads((Path(__file__).resolve().parents[3] / "contracts/fixtures/payslips.json").read_text())


def same(e, a, path="$"):
    if isinstance(e, dict):
        assert isinstance(a, dict), path
        for k in set(e) | set(a):
            same(e.get(k), a.get(k), f"{path}.{k}")
    elif isinstance(e, list):
        assert isinstance(a, list) and len(e) == len(a), f"{path}: {e} != {a}"
        for i, (x, y) in enumerate(zip(e, a, strict=True)):
            same(x, y, f"{path}[{i}]")
    elif isinstance(e, (int, float)) and not isinstance(e, bool):
        assert isinstance(a, (int, float)) and math.isclose(e, a, rel_tol=1e-12, abs_tol=1e-9), f"{path}: {e} != {a}"
    else:
        assert e == a, f"{path}: {e!r} != {a!r}"


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_matches_browser_parser(case):
    same(case["expect"], parse_payslip_text(case["text"], f"{case['id']}.pdf"))
