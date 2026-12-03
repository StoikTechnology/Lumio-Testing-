import gzip
import json
import os
from pathlib import Path

import pytest

FIXTURES = Path(os.environ.get("LUMIO_PARITY_DIR") or Path(__file__).resolve().parents[4] / "contracts/fixtures/engine")


def _cases(kind: str):
    files = sorted((FIXTURES / kind).glob("*.json.gz"))
    only = os.environ.get("PARITY_ONLY")
    if only:
        files = [f for f in files if only in f.name]
    return files


def load(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def pytest_generate_tests(metafunc):
    if "journey_case" in metafunc.fixturenames:
        files = _cases("journey")
        metafunc.parametrize("journey_case", files, ids=[f.name.removesuffix(".json.gz") for f in files])
    if "matrix_case" in metafunc.fixturenames:
        files = _cases("matrix")
        metafunc.parametrize("matrix_case", files, ids=[f.name.removesuffix(".json.gz") for f in files])


@pytest.fixture
def case(request):
    return None
