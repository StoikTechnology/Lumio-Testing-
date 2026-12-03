"""
Payslip extraction pipeline.

    file ──► text layer (PDF) ──► rules parser ──────────────────────┐
       └───► Claude (PDF document block / image block;               │
             structured outputs, json_schema) ────────────────────────┴─► reconcile ─► result
       (or the optional OpenAI / Azure OpenAI provider)

* LLM configured + reachable: the model's reading is used; the rules parser
  independently re-reads the text layer and any material disagreement on money
  figures becomes a warning for the credit team (and lowers confidence).
* No LLM (or it fails): the rules parser result is returned (method "text-parser").
* Scanned PDF / image with no LLM: needs_review.
Every result carries `llmStatus`: "ok" (model reading used), "fallback" (model configured but
failed — `llmError` has a short reason code such as rate_limited / timeout / refusal /
invalid_output) or "off" (no model configured). Model failures never raise to the caller.
The model call runs inside an overall deadline (LLM_EXTRACT_DEADLINE_S, below the core API's
60 s wait). When it passes, the call is cancelled and the rules result is returned
(llmError "timeout").
Results are cached in Redis by prompt version + provider + model + file hash, so a re-upload
never re-bills the model. A rules fallback caused by a provider failure (429, outage, refusal,
deadline) is cached under a separate `fallback` key for only LLM_FALLBACK_CACHE_TTL_S
(10 min by default). A retry from the core API within that window does not bill the model
again, and a later upload of the same file retries the model.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import re
from datetime import date
from typing import Any

from app import cache
from app.anika.voice import sanitise
from app.config import get_settings
from app.extract.rules import parse_payslip_text
from app.extract.schema import PROMPT_VERSION
from app.extract.text import has_text, pdf_text
from app.providers.base import Provider, ProviderError

log = logging.getLogger("anika.extract")

REQUIRED = ("employer", "grossThisPeriod", "frequency", "payDate")
CROSS_CHECK = {
    "grossThisPeriod": "pay before tax",
    "netThisPeriod": "pay after tax",
    "ytdGross": "pay before tax so far this financial year",
    "taxThisPeriod": "tax withheld",
}
# Field names in the customer's words (warnings are shown to the customer as well as the credit team).
FIELD_WORDS = {
    **CROSS_CHECK,
    "superThisPeriod": "super",
    "baseThisPeriod": "base pay",
    "variableThisPeriod": "overtime and allowances",
    "hourlyRate": "hourly rate",
    "periodStart": "pay period start date",
    "periodEnd": "pay period end date",
    "payDate": "pay date",
}
NOT_A_PAYSLIP = "This document doesn't look like a payslip. Upload your most recent payslip instead."
SCANNED = "This looks like a scan or photo, so we'll read it ourselves and check it with you if we need to."
AI_FALLBACK = "Anika couldn't read this payslip, so we used the text on the document instead. We'll check it with you if we need to."
NET_ABOVE_GROSS = "Your pay after tax is higher than your pay before tax. We'll check it with you."
NOT_RECONCILED = "Your pay before tax, less tax, doesn't match your pay after tax. There may be other deductions, such as extra super. We'll check it with you."
YTD_BELOW = "Your pay before tax so far this financial year is lower than this pay. We'll check it with you."
# The rules parser's warnings are frozen in contracts/fixtures/payslips.json, so they're reworded here.
RULES_WARNINGS = {
    "Net pay exceeds gross pay": NET_ABOVE_GROSS,
    "Gross − tax does not reconcile to net (other deductions?)": NOT_RECONCILED,
    "YTD gross is lower than this period gross": YTD_BELOW,
}

NUMERIC = {
    "grossThisPeriod",
    "netThisPeriod",
    "taxThisPeriod",
    "superThisPeriod",
    "ytdGross",
    "baseThisPeriod",
    "variableThisPeriod",
    "hourlyRate",
}
DATES = {"periodStart", "periodEnd", "payDate"}
ALLOWED = NUMERIC | DATES | {"employer", "abn", "employeeName", "employmentBasis", "frequency"}


def _clean(raw: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Validate the model's fields: right types, real dates, sane numbers. Drops anything else."""
    out: dict[str, Any] = {}
    issues: list[str] = []
    for k, v in raw.items():
        if k not in ALLOWED or v in (None, ""):
            continue
        if k in NUMERIC:
            try:
                n = float(v)
            except (TypeError, ValueError):
                issues.append(f"We couldn't read the {FIELD_WORDS.get(k, 'amount')}.")
                continue
            if n < 0 or n > 1_000_000:
                issues.append(f"The {FIELD_WORDS.get(k, 'amount')} looks unusual. We'll check it with you.")
                continue
            out[k] = int(n) if n.is_integer() else round(n, 2)
        elif k in DATES:
            try:
                out[k] = date.fromisoformat(str(v)[:10]).isoformat()
            except ValueError:
                issues.append(f"We couldn't read the {FIELD_WORDS.get(k, 'date')}.")
        elif k == "abn":
            digits = re.sub(r"\D", "", str(v))
            if len(digits) == 11:
                out[k] = digits
        else:
            out[k] = str(v).strip()[:200]
    return out, issues


def _sanity(fields: dict[str, Any]) -> list[str]:
    w = []
    g, n, t = fields.get("grossThisPeriod"), fields.get("netThisPeriod"), fields.get("taxThisPeriod")
    if g and n and n > g:
        w.append(NET_ABOVE_GROSS)
    if g and n and t and abs(g - t - n) > g * 0.25:
        w.append(NOT_RECONCILED)
    if fields.get("ytdGross") and g and fields["ytdGross"] < g:
        w.append(YTD_BELOW)
    return w


def _status(fields: dict[str, Any]) -> tuple[str, list[str]]:
    missing = [k for k in REQUIRED if k not in fields]
    return ("extracted" if len(missing) <= 1 and fields.get("grossThisPeriod") else "needs_review"), missing


def reconcile(llm: dict[str, Any], rules: dict[str, Any] | None, model: str) -> dict[str, Any]:
    raw = llm.get("fields") or {}
    if raw.get("isPayslip") is False:
        return {
            "status": "needs_review",
            "fields": {},
            "fieldConfidence": {},
            "confidence": 0,
            "missing": list(REQUIRED),
            "warnings": [NOT_A_PAYSLIP],
            "method": "llm",
            "model": model,
            "promptVersion": PROMPT_VERSION,
        }
    fields, issues = _clean(raw)
    c = raw.get("confidence")
    overall = float(c) if isinstance(c, (int, float)) else 0.9
    unsure = set(raw.get("uncertainFields") or [])
    conf = {k: (min(float(overall), 0.6) if k in unsure else float(overall)) for k in fields}
    warnings = [sanitise(str(w)[:240]) for w in (raw.get("warnings") or [])][:8] + issues
    disagreements = []
    if rules and rules.get("fields"):
        rf = rules["fields"]
        for k, label in CROSS_CHECK.items():
            a, b = fields.get(k), rf.get(k)
            if a is not None and b is not None and abs(a - b) > max(1.0, 0.01 * max(a, b)):
                disagreements.append(k)
                conf[k] = min(conf.get(k, 0.9), 0.5)
                warnings.append(f"We read the {label} as ${a:,.2f}, but the text on the document says ${b:,.2f}. We'll check it with you.")
    warnings += [w for w in _sanity(fields) if w not in warnings]
    status, missing = _status(fields)
    base_conf = sum(conf.values()) / len(conf) if conf else 0.9
    confidence = max(0, round(base_conf * (1 - 0.15 * len(missing)) * (0.85 if disagreements else 1) * 100))
    return {
        "status": status,
        "fields": fields,
        "fieldConfidence": conf,
        "confidence": confidence,
        "missing": missing,
        "warnings": warnings,
        "method": "llm+rules" if rules else "llm",
        "model": model,
        "promptVersion": PROMPT_VERSION,
        "crossCheck": {"rulesStatus": rules.get("status") if rules else None, "disagreements": disagreements},
    }


def _cache_keys(data: bytes, provider: Provider | None) -> tuple[str, str]:
    """(normal key, short-lived rules-fallback key) for this file + prompt version + provider + model."""
    who = f"{provider.name}:{provider.model}" if provider else "rules"
    digest = hashlib.sha256(data).hexdigest()
    return f"payslip:{PROMPT_VERSION}:{who}:{digest}", f"payslip:{PROMPT_VERSION}:{who}:fallback:{digest}"


async def extract(data: bytes, file_name: str, media_type: str, provider: Provider | None) -> dict[str, Any]:
    s = get_settings()
    deadline = asyncio.get_running_loop().time() + s.llm_extract_deadline_s  # the clock starts when the request arrives
    key, fallback_key = _cache_keys(data, provider)
    if (hit := await cache.get_json(key)) is not None:
        return {**hit, "cached": True}
    if provider is not None and (hit := await cache.get_json(fallback_key)) is not None:
        return {**hit, "cached": True}

    text = pdf_text(data) if media_type == "application/pdf" else data.decode("utf-8", "replace") if media_type.startswith("text/") else ""
    rules = parse_payslip_text(text, file_name) if has_text(text) else None
    if rules:
        _tidy_columns(rules["fields"], text)

    result: dict[str, Any]
    cache_key, ttl = key, s.cache_ttl_s
    if provider is not None:
        try:
            # PDFs: always pass the text layer (empty for scans — the provider then sends the file itself).
            hint = text if media_type == "application/pdf" else (text or None)
            async with asyncio.timeout_at(deadline):
                llm = await provider.extract_payslip(data, media_type, hint)
            result = reconcile(llm, rules, llm.get("model") or provider.model)
            result["llmStatus"] = "ok"
        except Exception as e:  # ProviderError, deadline, or an unexpected provider bug — never a 500 to the core API
            if isinstance(e, ProviderError):
                reason = e.reason
            elif isinstance(e, TimeoutError):
                reason = "timeout"
                log.warning("LLM extraction exceeded the %gs deadline; cancelled", s.llm_extract_deadline_s)
            else:
                reason = "error"
            log.warning("LLM extraction failed, using rules parser: reason=%s error=%s", reason, type(e).__name__)
            result = _rules_result(rules, AI_FALLBACK)
            result |= {"llmStatus": "fallback", "llmError": reason}
            cache_key, ttl = fallback_key, s.llm_fallback_cache_ttl_s
    else:
        result = _rules_result(rules, None)
        result["llmStatus"] = "off"
    result["fileName"] = file_name
    if ttl > 0 and result["status"] != "error":
        await cache.set_json(cache_key, result, ttl)
    return result


def _tidy_columns(fields: dict[str, Any], text: str) -> None:
    """Layout-mode PDF text keeps table columns on one line, so a header like
    'ACME Pty Ltd        PAYSLIP' can be read as the employer. Cut names at the column gap."""
    for key in ("employer", "employeeName"):
        val = fields.get(key)
        if not val:
            continue
        first = val.split()[0]
        for raw in text.splitlines():
            if first in raw and re.search(r"\S\s{3,}\S", raw):
                seg = next((part.strip() for part in re.split(r"\s{3,}", raw) if part.strip().startswith(first) or first in part), None)
                if seg and val.startswith(seg.split(":")[-1].strip()[: len(first)]) and len(seg) < len(val):
                    fields[key] = re.sub(r"^.*?[:-]\s*", "", seg) if key == "employeeName" and ":" in seg else seg
                break


def _rules_result(rules: dict[str, Any] | None, note: str | None) -> dict[str, Any]:
    if rules is None:
        return {
            "status": "needs_review",
            "fields": {},
            "fieldConfidence": {},
            "confidence": 0,
            "missing": list(REQUIRED),
            "warnings": [SCANNED],
            "method": "none",
        }
    out = {k: rules[k] for k in ("status", "fields", "fieldConfidence", "confidence", "missing", "warnings")}
    out["warnings"] = [RULES_WARNINGS.get(w) or sanitise(str(w)) for w in out["warnings"]] + ([note] if note else [])
    out["method"] = "text-parser"
    return out
