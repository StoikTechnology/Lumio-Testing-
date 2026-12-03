"""Lender Metrix: Python match() == TypeScript LM.match() on fuzzed scenarios."""
import copy

import pytest

from .compare import assert_same
from .conftest import load

lm = pytest.importorskip("app.engine.lender_metrix.engine", reason="lender_metrix.engine not ported yet")


def test_match(matrix_case):
    c = load(matrix_case)
    expected = c["expect"]
    if isinstance(expected, dict) and "error" in expected:
        with pytest.raises(ValueError, match=expected["error"].replace(".", r"\.")):
            lm.match(copy.deepcopy(c["scenario"]))
        return
    assert_same(expected, lm.match(copy.deepcopy(c["scenario"])), c["id"])
