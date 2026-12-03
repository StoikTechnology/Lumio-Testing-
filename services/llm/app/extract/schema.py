"""
Payslip extraction schema shared by the model providers and the reconcile step.

PAYSLIP_SCHEMA is a structured-outputs JSON schema accepted by both Claude
(`output_config.format = {"type": "json_schema", ...}`) and OpenAI strict `json_schema`: every
property is listed in `required`, `additionalProperties` is false, and "optional" values are
nullable types. It only uses keywords both support (type / type arrays, enum, description,
items) — no minimum / maximum / pattern. Note Claude's documented limit of 16 union-typed
(nullable) parameters per request: this schema uses exactly 16, so make a new field
non-nullable (or drop one) rather than adding another nullable one.

The model therefore always returns every key; `normalise_fields` turns the nulls back into the
sparse shape the rest of the pipeline expects (absent key = not on the document).
"""

from __future__ import annotations

from typing import Any

# Bump when the prompt or schema changes — it is part of the extraction cache key.
PROMPT_VERSION = "payslip-extract-2026-10.4"

TEXT = {"type": "string"}
NULLABLE_TEXT = {"type": ["string", "null"]}
NULLABLE_MONEY = {"type": ["number", "null"]}

PAYSLIP_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "isPayslip": {"type": "boolean"},
        "employer": NULLABLE_TEXT,
        "abn": {"type": ["string", "null"], "description": "11 digits, no spaces"},
        "employeeName": NULLABLE_TEXT,
        "employmentBasis": {"type": ["string", "null"], "enum": ["full-time", "part-time", "casual", "permanent", "contract", None]},
        "frequency": {"type": ["string", "null"], "enum": ["weekly", "fortnightly", "monthly", None]},
        "periodStart": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
        "periodEnd": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
        "payDate": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
        "grossThisPeriod": NULLABLE_MONEY,
        "netThisPeriod": NULLABLE_MONEY,
        "taxThisPeriod": NULLABLE_MONEY,
        "superThisPeriod": NULLABLE_MONEY,
        "ytdGross": NULLABLE_MONEY,
        "baseThisPeriod": NULLABLE_MONEY,
        "variableThisPeriod": NULLABLE_MONEY,
        "hourlyRate": NULLABLE_MONEY,
        "confidence": {"type": "number", "description": "0–1: how legible and unambiguous the document is"},
        "uncertainFields": {"type": "array", "items": TEXT, "description": "Field names you are unsure about"},
        "warnings": {"type": "array", "items": TEXT},
    },
}
PAYSLIP_SCHEMA["required"] = list(PAYSLIP_SCHEMA["properties"])


_JSON_TYPES: dict[str, tuple[type, ...]] = {
    "string": (str,),
    "number": (int, float),
    "boolean": (bool,),
    "array": (list,),
    "null": (type(None),),
}


def schema_errors(raw: Any) -> list[str]:
    """Field names (never values) where `raw` does not conform to PAYSLIP_SCHEMA; empty = valid.

    Structured outputs should always conform, so any error means the reply is unusable
    (refusal text, truncation, a model / API change) and the caller falls back to the rules parser.
    """
    if not isinstance(raw, dict):
        return ["<root>"]
    props: dict[str, Any] = PAYSLIP_SCHEMA["properties"]
    errors = [k for k in raw if k not in props] + [k for k in PAYSLIP_SCHEMA["required"] if k not in raw]
    for k, v in raw.items():
        spec = props.get(k)
        if spec is None:
            continue
        types = spec["type"] if isinstance(spec["type"], list) else [spec["type"]]
        ok = any(isinstance(v, _JSON_TYPES[t]) and not (t == "number" and isinstance(v, bool)) for t in types)
        if ok and "enum" in spec and v not in spec["enum"]:
            ok = False
        if ok and isinstance(v, list) and not all(isinstance(x, str) for x in v):
            ok = False
        if not ok:
            errors.append(k)
    return errors


def normalise_fields(raw: dict[str, Any]) -> dict[str, Any]:
    """Strict-schema reply → the sparse dict `reconcile` expects.

    Null / empty-string values are dropped, unknown keys are dropped, list fields are
    coerced to lists of strings and `confidence` is clamped to 0–1 (dropped if not numeric).
    """
    props = PAYSLIP_SCHEMA["properties"]
    out: dict[str, Any] = {}
    for k, v in raw.items():
        if k not in props or v is None or v == "":
            continue
        if k in ("uncertainFields", "warnings"):
            out[k] = [str(x) for x in v if x not in (None, "")] if isinstance(v, list) else []
        elif k == "confidence":
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                out[k] = min(max(float(v), 0.0), 1.0)
        else:
            out[k] = v
    out.setdefault("uncertainFields", [])
    out.setdefault("warnings", [])
    return out
