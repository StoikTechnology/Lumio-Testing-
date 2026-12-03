"""
AION SECTION RULES — required fields, sensitivity and lightweight validation.
The only implementation (the browser copy, integrations/aion/schema.ts, was retired).
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from app.engine.js import includes, js_entries, js_str, truthy

from ._compat import NOT_WS_AT, js_char_at, js_len, js_slice, prop
from .mapping import SECTION_KEYS

# Dotted paths that must be present (non-null, non-empty) for a section to be "complete".
REQUIRED: dict[str, list[str]] = {
    "application": ["loanUse", "product.code"],
    "loan": ["amountToFinance", "termMonths", "purpose.code"],
    "applicant.personal": ["firstName", "lastName", "dateOfBirth", "mobile", "email", "addresses.0.formatted"],
    "applicant.employment": ["employments.0.type"],
    "applicant.income": ["sources.0.type", "sources.0.grossAmount", "sources.0.frequency"],
    "applicant.liabilities": [],
    "applicant.assets": [],
    "applicant.expenses": ["householdMonthly"],
    "household": [],
    "consents": ["declarations.0.accepted"],
    "assessment": ["engine.policyVersion"],
    "documents": [],
    "bankStatements": [],
    "business": ["entityName", "abn", "structure"],
    "directors": ["parties.0.name"],
    "businessFinancials": [],
    "businessAssetsLiabilities": [],
    "creditFile": ["bureau", "score"],
}

# Fields encrypted at rest by the API and masked in logs / audit trail.
# (Sections not listed are stored encrypted as a whole anyway; this drives masking.)
PII_PATHS: list[str] = [
    "firstName", "middleName", "lastName", "dateOfBirth", "mobile", "email", "addresses", "employerPhone",
    "partner", "jointApplicant", "parties", "vin", "registration", "extracted", "tfn",
]

_MOBILE_RE = re.compile(r"\+614[0-9]{8}")
_EMAIL_RE = re.compile(f"{NOT_WS_AT}+@{NOT_WS_AT}+\\.{NOT_WS_AT}{{2,}}")
_MISSING = object()


def _is_object(v: Any) -> bool:
    """typeof v === 'object' && v !== null (arrays and Dates count)."""
    return isinstance(v, (dict, list, date))


def _path_get(o: Any, path: str) -> Any:
    """path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o) — undefined -> _MISSING."""
    v: Any = o
    for k in path.split("."):
        if v is None or v is _MISSING:
            v = _MISSING
            continue
        v = prop(v, k, _MISSING)
    return v


def _key_str(section: Any) -> str:
    """`${section.key}` — a missing key prints as "undefined"."""
    k = section.get("key", _MISSING) if isinstance(section, dict) else _MISSING
    return "undefined" if k is _MISSING else js_str(k)


def validate_section(section: Any) -> list[str]:
    """Error messages for a section payload ([] when valid). Returns a list, like the JS."""
    errors: list[str] = []
    if not truthy(section) or not _is_object(section):
        return ["Body must be a section object"]
    sec: dict = section if isinstance(section, dict) else {}
    key = sec.get("key")
    if not includes(SECTION_KEYS, key):
        errors.append(f'Unknown section "{_key_str(section)}"')
    if not truthy(sec.get("schemaVersion")):
        errors.append("schemaVersion is required")
    data = sec.get("data")
    if not truthy(data) or not _is_object(data):
        errors.append("data must be an object")
    else:
        req_key = key if isinstance(key, str) else _key_str(section)
        for p in REQUIRED.get(req_key, []):
            v = _path_get(data, p)
            if v is _MISSING or v is None or (isinstance(v, str) and v == "") or (v is False and p.endswith("accepted")):
                errors.append(f"{_key_str(section)}: {p} is required")
        if key == "applicant.personal":
            m = prop(data, "mobile")
            if truthy(m) and not _MOBILE_RE.fullmatch(js_str(m)):
                errors.append("applicant.personal: mobile must be an Australian mobile in E.164 (+614…)")
            email = prop(data, "email")
            if truthy(email) and not _EMAIL_RE.fullmatch(js_str(email)):
                errors.append("applicant.personal: email is invalid")
        if key == "consents" and prop(data, "creditCheckConsent") is not True:
            pass  # allowed, but the API must not run a credit check
    return errors


def mask_pii(value: Any, depth: int = 0) -> Any:
    """Replace PII values with masked placeholders (for logs and the audit trail)."""
    if depth > 8 or value is None:
        return value
    if isinstance(value, list):
        return [mask_pii(v, depth + 1) for v in value]
    if isinstance(value, date):
        return {}  # Object.entries(new Date()) is []
    if not isinstance(value, dict):
        return value
    out: dict = {}
    for k, v in js_entries(value):
        if k in PII_PATHS:
            if v is None:
                out[k] = v
            elif isinstance(v, str):
                out[k] = "••" if js_len(v) <= 2 else f"{js_char_at(v, 0)}•••{js_slice(v, -1)}"
            else:
                out[k] = "[redacted]"
        else:
            out[k] = mask_pii(v, depth + 1)
    return out
