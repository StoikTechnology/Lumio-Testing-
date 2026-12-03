"""
The API contract (contracts/api/openapi.json) applied without FastAPI or Pydantic.

FastAPI checks every request body against the route's Pydantic model and passes every response
through its `response_model` (unknown keys dropped, defaults filled, numbers coerced). The demo
runtime does the same from the exported contract, so a demo response has exactly the shape the
real API returns, and a route added to the API (after `make openapi`) gets its request checks and
response shape here with no extra code.
"""

from __future__ import annotations

import json
import re
from functools import cache
from typing import Any

from app.engine.reference import contracts_dir

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@cache
def spec() -> dict[str, Any]:
    with open(contracts_dir() / "api" / "openapi.json", encoding="utf-8") as f:
        data: dict[str, Any] = json.load(f)
    return data


def operation(method: str, path: str) -> dict[str, Any] | None:
    """The contract's operation for a route template (e.g. PUT /v1/applications/{app_id}/journey)."""
    op: dict[str, Any] | None = (spec().get("paths", {}).get(path) or {}).get(method.lower())
    return op


def request_schema(op: dict[str, Any] | None) -> tuple[str | None, dict[str, Any] | None]:
    """(media type, schema) of the operation's request body."""
    content = ((op or {}).get("requestBody") or {}).get("content") or {}
    for media, body in content.items():
        return media, body.get("schema")
    return None, None


def response_schema(op: dict[str, Any] | None, status: int) -> dict[str, Any] | None:
    res = ((op or {}).get("responses") or {}).get(str(status)) or {}
    return ((res.get("content") or {}).get("application/json") or {}).get("schema")


def _resolve(schema: dict[str, Any]) -> dict[str, Any]:
    while "$ref" in schema:
        name = schema["$ref"].rsplit("/", 1)[1]
        schema = spec()["components"]["schemas"][name]
    return schema


def _kind(v: Any) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, int):
        return "integer"
    if isinstance(v, float):
        return "number"
    if isinstance(v, str):
        return "string"
    if isinstance(v, list):
        return "array"
    if isinstance(v, dict):
        return "object"
    return "unknown"


def _types(schema: dict[str, Any]) -> set[str]:
    s = _resolve(schema)
    if "anyOf" in s:
        return set().union(*(_types(x) for x in s["anyOf"]))
    if "type" in s:
        return {s["type"]}
    if "properties" in s:
        return {"object"}
    return {"any"}


def _variant(value: Any, variants: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The anyOf member Pydantic picks for a value (exact type first, then int → float)."""
    k = _kind(value)
    for v in variants:
        if k in _types(v) or "any" in _types(v):
            return v
    if k == "integer":
        for v in variants:
            if "number" in _types(v):
                return v
    return None


class ShapeError(ValueError):
    pass


# ── responses ───────────────────────────────────────────────────────────────
def shape(value: Any, schema: dict[str, Any] | None, *, exclude_unset: bool = False, at: str = "response") -> Any:
    """Serialize `value` as the response model would: drop undeclared keys, fill declared defaults,
    coerce integers / floats; ShapeError when a required field is missing."""
    if schema is None:
        return value
    s = _resolve(schema)
    if "anyOf" in s:
        if value is None and "null" in _types(s):
            return None
        v = _variant(value, s["anyOf"])
        if v is None:
            raise ShapeError(f"{at}: {_kind(value)} doesn't match the contract")
        return shape(value, v, exclude_unset=exclude_unset, at=at)
    t = s.get("type") or ("object" if "properties" in s else None)
    if t == "object" and isinstance(value, dict):
        props: dict[str, Any] = s.get("properties") or {}
        if not props:
            extra = s.get("additionalProperties")
            if isinstance(extra, dict) and extra:
                return {k: shape(v, extra, exclude_unset=exclude_unset, at=f"{at}.{k}") for k, v in value.items()}
            return value
        out = {k: shape(v, props[k], exclude_unset=exclude_unset, at=f"{at}.{k}") for k, v in value.items() if k in props}
        for k, p in props.items():
            if k in out:
                continue
            if k in (s.get("required") or []):
                raise ShapeError(f"{at}.{k} is required by the contract")
            if not exclude_unset and "default" in p:
                out[k] = p["default"]
        return out
    if t == "array" and isinstance(value, list):
        item = s.get("items")
        return [shape(v, item, exclude_unset=exclude_unset, at=f"{at}[{i}]") for i, v in enumerate(value)] if item else value
    if t == "integer" and isinstance(value, float) and value.is_integer():
        return int(value)
    if t == "number" and _kind(value) == "integer":
        return float(value)
    return value


# ── requests ────────────────────────────────────────────────────────────────
def validate(value: Any, schema: dict[str, Any] | None, loc: list[str | int]) -> tuple[Any, list[dict[str, Any]]]:
    """Check a request body (or form) against the contract. Returns (value with defaults, errors in
    the API's {"loc", "msg"} detail shape)."""
    if schema is None:
        return value, []
    s = _resolve(schema)
    if "anyOf" in s:
        if value is None and "null" in _types(s):
            return None, []
        v = _variant(value, s["anyOf"])
        if v is None:
            return value, [{"loc": loc, "msg": f"Input should be {' or '.join(sorted(_types(s)))}"}]
        return validate(value, v, loc)
    t = s.get("type") or ("object" if "properties" in s else None)
    k = _kind(value)
    if t and t != k and not (t == "number" and k == "integer"):
        return value, [{"loc": loc, "msg": f"Input should be a valid {t}"}]
    errs: list[dict[str, Any]] = []
    if t == "object":
        props: dict[str, Any] = s.get("properties") or {}
        out = dict(value)
        for name in s.get("required") or []:
            if name not in value:
                errs.append({"loc": [*loc, name], "msg": "Field required"})
        for name, p in props.items():
            if name in value:
                out[name], e = validate(value[name], p, [*loc, name])
                errs += e
            elif "default" in p:
                out[name] = p["default"]
        return out, errs
    if t == "array":
        if "maxItems" in s and len(value) > s["maxItems"]:
            errs.append({"loc": loc, "msg": f"List should have at most {s['maxItems']} items"})
        item = s.get("items")
        out_list = []
        for i, v in enumerate(value):
            x, e = validate(v, item, [*loc, i]) if item else (v, [])
            out_list.append(x)
            errs += e
        return out_list, errs
    if t == "string":
        if "maxLength" in s and len(value) > s["maxLength"]:
            errs.append({"loc": loc, "msg": f"String should have at most {s['maxLength']} characters"})
        if "minLength" in s and len(value) < s["minLength"]:
            errs.append({"loc": loc, "msg": f"String should have at least {s['minLength']} characters"})
        if "pattern" in s and not re.search(s["pattern"], value):
            errs.append({"loc": loc, "msg": f"String should match pattern '{s['pattern']}'"})
        if s.get("format") == "email" and not _EMAIL.match(value):
            errs.append({"loc": loc, "msg": "value is not a valid email address"})
        if "enum" in s and value not in s["enum"]:
            errs.append({"loc": loc, "msg": f"Input should be {' or '.join(map(repr, s['enum']))}"})
    if t in ("integer", "number"):
        for key, ok, word in (
            ("minimum", lambda a, b: a >= b, "greater than or equal to"),
            ("maximum", lambda a, b: a <= b, "less than or equal to"),
            ("exclusiveMinimum", lambda a, b: a > b, "greater than"),
            ("exclusiveMaximum", lambda a, b: a < b, "less than"),
        ):
            if key in s and not ok(value, s[key]):
                errs.append({"loc": loc, "msg": f"Input should be {word} {s[key]}"})
    return value, errs
