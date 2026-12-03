"""contracts/api/openapi.json is generated from the app — it must not drift."""

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "export_openapi.py"


def test_openapi_contract_is_current():
    spec = importlib.util.spec_from_file_location("export_openapi", SCRIPT)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.OUT.exists(), "run scripts/export_openapi.py"
    assert mod.OUT.read_text(encoding="utf-8") == mod.render(), "contracts/api/openapi.json is stale — run scripts/export_openapi.py"
