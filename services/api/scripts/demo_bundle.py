"""Package the Python the in-browser demo runs (apps/web `npm run build:demo`) into one zip.

    python3 services/api/scripts/demo_bundle.py --out apps/web/node_modules/.lumio-demo/lumio-python.zip [--list]

The zip mirrors the repository layout under `lumio/`, so the code finds its files exactly as it does
in the repo (contracts_dir(), the LLM service next to the API):

    lumio/services/api/app/…      the engines, journey rules, validation, Aion mapping, customer view,
                                  the pure service rules and app/demo (the runtime)
    lumio/services/llm/app/…      the LLM service's rules parser, PDF text, voice and explanation templates
    lumio/contracts/…             reference data and the OpenAPI contract
    lumio/site-packages/pypdf/…   pypdf (pure Python), from the LLM service's environment
    lumio/zoneinfo/Australia/Sydney   the engines' time zone (Pyodide has no tz database)

The demo worker unpacks it into Pyodide's file system and adds lumio/services/api and
lumio/site-packages to sys.path. tests/demo/test_bundle.py imports the runtime from an unpacked
bundle with nothing but the standard library, so a module missing here fails the tests.
Needs only the standard library (any Python 3.11+).
"""

from __future__ import annotations

import argparse
import importlib.util
import os
import sys
import zipfile
import zoneinfo
from collections.abc import Iterator
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
API = ROOT / "services" / "api"
LLM = ROOT / "services" / "llm"
TIMEZONE = "Australia/Sydney"

# The API modules the runtime imports: whole packages, then single modules (no database, cache,
# network or framework code — tests/demo/test_imports.py).
API_PACKAGES = ["app/engine", "app/aion", "app/validation", "app/demo"]
API_MODULES = [
    "app/__init__.py",
    "app/core/__init__.py",
    "app/core/access.py",
    "app/core/digest.py",
    "app/core/errors.py",
    "app/services/__init__.py",
    "app/services/abr_register.py",
    "app/services/account_rules.py",
    "app/services/bank_rules.py",
    "app/services/bureau.py",
    "app/services/collateral_rules.py",
    "app/services/customer_copy.py",
    "app/services/customer_view.py",
    "app/services/document_rules.py",
    "app/services/journey_core.py",
    "app/services/market_rates.py",
    "app/services/party_rules.py",
    "app/services/workflow_rules.py",
]
LLM_MODULES = [
    "app/__init__.py",
    "app/anika/__init__.py",
    "app/anika/explain.py",
    "app/anika/voice.py",
    "app/extract/__init__.py",
    "app/extract/payslip.py",
    "app/extract/rules.py",
    "app/extract/schema.py",
    "app/extract/text.py",
    "app/providers/base.py",
    "app/prompts/anika_explain.md",
]
CONTRACTS = ["contracts/reference-data", "contracts/api/openapi.json"]
FIXED_TIME = (2026, 1, 1, 0, 0, 0)  # reproducible zips


def _py_files(directory: Path) -> Iterator[Path]:
    for p in sorted(directory.rglob("*")):
        if p.is_file() and "__pycache__" not in p.parts and p.suffix in (".py", ".json"):
            yield p


def pypdf_dir() -> Path:
    """pypdf from $LUMIO_PYPDF_DIR, the LLM service's (or the API's) virtualenv, or this interpreter."""
    if env := os.environ.get("LUMIO_PYPDF_DIR"):
        return Path(env)
    for venv in (LLM / ".venv", API / ".venv"):
        for found in sorted(venv.glob("lib/python3*/site-packages/pypdf")):
            return found
    spec = importlib.util.find_spec("pypdf")
    if spec and spec.origin:
        return Path(spec.origin).parent
    raise SystemExit("pypdf not found: run `make setup` (services/llm virtualenv) or set LUMIO_PYPDF_DIR")


def tz_file() -> Path | None:
    for base in zoneinfo.TZPATH:
        p = Path(base) / TIMEZONE
        if p.is_file():
            return p
    spec = importlib.util.find_spec("tzdata")
    if spec and spec.origin:
        p = Path(spec.origin).parent / "zoneinfo" / TIMEZONE
        if p.is_file():
            return p
    return None


def entries() -> list[tuple[str, Path]]:
    """(name in the zip, source file) for everything the demo runtime needs."""
    out: list[tuple[str, Path]] = []
    for pkg in API_PACKAGES:
        out += [(f"lumio/services/api/{p.relative_to(API).as_posix()}", p) for p in _py_files(API / pkg)]
    out += [(f"lumio/services/api/{m}", API / m) for m in API_MODULES]
    out += [(f"lumio/services/llm/{m}", LLM / m) for m in LLM_MODULES]
    for c in CONTRACTS:
        src = ROOT / c
        files = _py_files(src) if src.is_dir() else [src]
        out += [(f"lumio/{p.relative_to(ROOT).as_posix()}", p) for p in files]
    pypdf = pypdf_dir()
    out += [(f"lumio/site-packages/pypdf/{p.relative_to(pypdf).as_posix()}", p) for p in _py_files(pypdf)]
    if (tz := tz_file()) is not None:
        out.append((f"lumio/zoneinfo/{TIMEZONE}", tz))
    missing = [str(src) for _, src in out if not src.is_file()]
    if missing:
        raise SystemExit("demo bundle: missing " + ", ".join(missing))
    return sorted(out)


def write(out: Path) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    files = entries()
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, src in files:
            info = zipfile.ZipInfo(name, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, src.read_bytes())
    tmp.replace(out)
    return len(files)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--list", action="store_true", help="print the files")
    args = ap.parse_args()
    n = write(args.out)
    if args.list:
        for name, _ in entries():
            print(name)
    print(f"demo bundle: {n} files, {args.out.stat().st_size / 1e6:.2f} MB → {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
