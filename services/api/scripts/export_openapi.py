"""Write the API's OpenAPI schema to contracts/api/openapi.json (sorted keys, indent 2).

    cd services/api && .venv/bin/python scripts/export_openapi.py [--check]

--check exits 1 when the committed file is out of date (for CI).
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
OUT = API_ROOT.parents[1] / "contracts" / "api" / "openapi.json"

sys.path.insert(0, str(API_ROOT))
# Production-independent output: the schema must not depend on the local environment.
os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("LOG_LEVEL", "WARNING")

from app.main import create_app  # noqa: E402


def render() -> str:
    return json.dumps(create_app().openapi(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main() -> int:
    text = render()
    if "--check" in sys.argv[1:]:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != text:
            print(f"{OUT} is out of date — run scripts/export_openapi.py", file=sys.stderr)
            return 1
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(API_ROOT.parents[1])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
