"""
Reference data shared with the web app: contracts/reference-data/*.json is the
single source of truth (the TypeScript modules in apps/web/src/data import the
same files): income types, purposes, products, privacy text, screens and the
assessment constants (assessment.json).
"""

from __future__ import annotations

import json
import os
from functools import cache
from pathlib import Path
from typing import Any


def contracts_dir() -> Path:
    env = os.environ.get("LUMIO_CONTRACTS_DIR")
    if env:
        return Path(env)
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "contracts" / "reference-data").is_dir():
            return parent / "contracts"
    raise RuntimeError("contracts/reference-data not found — set LUMIO_CONTRACTS_DIR")


@cache
def _load(name: str) -> Any:
    return json.loads((contracts_dir() / "reference-data" / name).read_text(encoding="utf-8"))


INCOME_TYPES: list[dict] = _load("income-types.json")
PURPOSES: list[dict] = _load("purposes.json")
_products = _load("products.json")
PRODUCT_CATALOG: dict[str, list[dict]] = _products["catalog"]
BUSINESS_PURPOSES: list[dict] = _products["businessPurposes"]
EQUIPMENT_CLASSES: list[dict] = _products["equipmentClasses"]
ALL_PRODUCTS: list[dict] = [*PRODUCT_CATALOG["personal"], *PRODUCT_CATALOG["business"]]
_privacy = _load("privacy.json")
PRIVACY_SECTIONS: list[dict] = _privacy["sections"]
DECLARATIONS: list[str] = _privacy["declarations"]
# The full Credit Guide and Privacy Policy (versions the customer accepts) and the declaration that accepts them.
CONSENT_DOCUMENTS: list[dict] = _privacy["documents"]
DOCUMENTS_DECLARATION: int = _privacy["documentsDeclaration"]
_screens = _load("screens.json")
SCREENS: list[dict] = _screens["screens"]
# Assessment constants (matrix categories, pricing-control limits, comparison benchmark,
# business house thresholds, labels) — the web UI reads the same file.
ASSESSMENT: dict[str, Any] = _load("assessment.json")


def product_by_id(pid: Any) -> dict:
    return next((p for p in ALL_PRODUCTS if p["id"] == pid), PRODUCT_CATALOG["personal"][0])


def is_asset_product(pid: Any) -> bool:
    return product_by_id(pid)["kind"] in ("asset", "commercial-asset")


def is_business_product(pid: Any) -> bool:
    return product_by_id(pid)["kind"].startswith("commercial")


def screen_applies(screen: dict, state: dict | None) -> bool:
    """A screen with a `when` condition (screens.json `conditions`) shows only when it holds."""
    when = screen.get("when")
    if not when:
        return True
    if when == "digitalSecurity":
        return (state or {}).get("loanType") != "novated" and (state or {}).get("securityType") == "digital"
    return True


def in_flow(screen: dict, flow: str, state: dict | None = None) -> bool:
    """In the flow; with `state`, also only when its condition holds (without it, every screen counts)."""
    return flow in screen["flows"] and (state is None or screen_applies(screen, state))


def flow_screens(flow: str, state: dict | None = None) -> list[dict]:
    return [{**s, "index": i} for i, s in enumerate(SCREENS) if in_flow(s, flow, state)]


def screen_index(sid: str) -> int:
    return next((i for i, s in enumerate(SCREENS) if s["id"] == sid), -1)
