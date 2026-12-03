"""The demo runtime must import in Pyodide (CPython in the browser): the standard library, the
API's pure modules, the LLM service's rules parser and pypdf — no database, cache, network or web
framework packages, and no Pydantic. (pypdf imports `cryptography` when it is installed, for
encrypted PDFs; Pyodide doesn't have it and pypdf does without.)"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[2]
FORBIDDEN = {"sqlalchemy", "asyncpg", "psycopg", "redis", "httpx", "fastapi", "starlette", "pydantic", "pydantic_settings",
             "pydantic_core", "anyio", "boto3", "orjson", "uvicorn", "alembic", "anthropic", "openai"}  # fmt: skip


def test_the_runtime_imports_only_what_the_browser_has():
    code = (
        "import json, sys; from app.demo import runtime, routes, llm; llm.modules(); "
        "runtime.handle('GET', '/v1/reference/aion-sections'); "
        "print(json.dumps(sorted(sys.modules)))"
    )
    out = subprocess.run([sys.executable, "-c", code], cwd=API, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr[-2000:]
    modules = json.loads(out.stdout.strip().splitlines()[-1])
    loaded = {m.split(".")[0] for m in modules}
    assert not loaded & FORBIDDEN, sorted(loaded & FORBIDDEN)
    assert "pypdf" in loaded
    ours = [m for m in modules if m.startswith(("app.db", "app.api", "app.core.security", "app.core.config", "app.core.cache", "app.services.journey"))
            and m != "app.services.journey_core"]  # fmt: skip
    assert not ours, ours
