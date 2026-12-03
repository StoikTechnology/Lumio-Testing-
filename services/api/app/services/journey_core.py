"""
Journey intake rules: the pure part of app/services/journey.py (no database, cache or network).

journey.py (and parties.py) gather the server-owned context from Postgres / Redis / the ABR and
call these functions; the in-browser demo runtime (app/demo) calls the same functions with its
in-memory store, so both apply exactly the same hardening, engines, mandatory-field checks,
section versioning and customer view.
"""

from __future__ import annotations

import copy
import time
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.aion.mapping import AION_SCHEMA_VERSION, SECTION_LABEL
from app.aion.schema import validate_section
from app.core.digest import canonical, sha256
from app.core.errors import ApiError
from app.engine import collateral
from app.engine.assess import POLICY_VERSION, run_assessment
from app.engine.pricing.approval_estimate import APPROVAL_ESTIMATE
from app.engine.pricing.rate_policy import CONTROLS, RATE_POLICY_VERSION
from app.engine.serialize import to_jsonable
from app.services.abr_register import UNVERIFIED, clean
from app.services.customer_view import customer_view as _customer_view
from app.validation.requirements import missing_for

ENGINE_VERSION = f"{POLICY_VERSION}|{RATE_POLICY_VERSION}|{APPROVAL_ESTIMATE['version']}|{AION_SCHEMA_VERSION}"

# Customer-supplied fields that the server always overrides.
SERVER_OWNED = ("pricingControls", "bureauScore", "quoteLog", "payslips", "uploadedDocs", "bankConnected", "bankConduct", "digitalCollateral")
# ABR facts in state.business: only ever the server's verification result (abr.verify), never the browser's.
ABR_FACTS = ("abnStatus", "abnRegisteredFrom", "gstRegistered", "gstRegisteredFrom", "acn", "entityType", "lookupSource")
PARTY_SECTIONS = [
    "applicant.personal",
    "applicant.employment",
    "household",
    "applicant.income",
    "applicant.assets",
    "applicant.liabilities",
    "applicant.expenses",
    "consents",
]
SUBMIT_REQUIRED = ["application", "loan", "applicant.personal", "applicant.income", "consents"]
ANIKA_TOPICS = {"matches", "repayment", "next-steps"}


# ── server-owned context ────────────────────────────────────────────────────
def default_pricing_controls() -> dict[str, Any]:
    """Pricing controls before a manager has saved any."""
    return {
        "brokerage": CONTROLS["brokerage"]["default"],
        "rateFlex": CONTROLS["rateFlex"]["default"],
        "brokerageLocked": False,
        "rateFlexLocked": False,
    }


def payslip_entry(doc_id: str, file_name: str | None, size: int, uploaded_at: str, x: dict[str, Any]) -> dict[str, Any]:
    """A server-extracted payslip (document + its extraction) in the shape the engines expect (state.payslips)."""
    return {
        "id": doc_id,
        "fileName": file_name,
        "size": size,
        "uploadedAt": uploaded_at,
        "status": x.get("status"),
        "fields": x.get("fields") or {},
        "confidence": x.get("confidence", 0),
        "warnings": x.get("warnings") or [],
        "missing": x.get("missing") or [],
        "method": x.get("method"),
    }


@dataclass(frozen=True)
class Verified:
    """What the server knows about an application (or, for a director / joint applicant, about that
    person's own documents) that the browser must never supply itself."""

    payslips: list[dict[str, Any]] = field(default_factory=list)
    uploaded_kinds: Iterable[str] = ()
    credit_report: dict[str, Any] | None = None  # latest credit file (main applicant only)
    bank_connected: bool = False
    bank_conduct: str | None = None
    parties: dict[str, dict[str, Any]] = field(default_factory=dict)  # ref → {status, progress, summary}
    collateral: dict[str, Any] | None = None  # digital currency security record (app/engine/collateral.py)


def harden_start(state: dict[str, Any], pricing: dict[str, Any], quotes: list[dict[str, Any]]) -> dict[str, Any]:
    """Step 1 of hardening: drop customer-supplied server-owned fields, add the pricing controls and quote log."""
    s = copy.deepcopy(state)
    for k in SERVER_OWNED:
        s.pop(k, None)
    s["pricingControls"] = pricing
    s["quoteLog"] = quotes
    return s


def abn_to_verify(s: dict[str, Any]) -> Any:
    """Step 2a: strip the browser's ABR facts from state.business and return the ABN to verify
    (None when there is no business or no ABN)."""
    b = s.get("business")
    if not isinstance(b, dict):
        return None
    for k in ABR_FACTS:
        b.pop(k, None)
    return b.get("abn") if clean(b.get("abn")) else None


def apply_abn_facts(s: dict[str, Any], facts: dict[str, Any] | None) -> None:
    """Step 2b: the server's ABN verification. Verified: status, entity name, registration dates and GST
    come from the register. Otherwise the business is "unverified": the engines treat ABN age / status as
    unknown (a pending condition). The customer's declared entity name and structure are kept."""
    b = s["business"]
    if facts is None:
        b["lookupSource"] = UNVERIFIED
        return
    b.update(facts)


def _norm_name(v: Any) -> str:
    return " ".join(str(v or "").lower().split())


def single_applicant_director(s: dict[str, Any]) -> None:
    """At most ONE director is the applicant — the one matching the applicant's name (else the first
    flagged). Extra `isApplicant` flags are cleared, so a co-director can never be marked complete
    with the applicant's own profile; they get their status from their own invite instead."""
    directors = [d for d in s.get("directors") or [] if isinstance(d, dict)]
    flagged = [d for d in directors if d.get("isApplicant")]
    if len(flagged) <= 1:
        return
    # The director record may or may not include the applicant's middle name.
    me = {n for n in (_norm_name(f"{s.get('firstName') or ''} {s.get('lastName') or ''}"),
                      _norm_name(f"{s.get('firstName') or ''} {s.get('middleName') or ''} {s.get('lastName') or ''}")) if n}  # fmt: skip
    keep = next((d for d in flagged if _norm_name(d.get("name")) in me), flagged[0])
    for d in flagged:
        if d is not keep:
            d["isApplicant"] = False


def harden_finish(s: dict[str, Any], verified: Verified | None, *, party: bool = False) -> dict[str, Any]:
    """Step 3: the application's verified data (None for an anonymous estimate: nothing verified yet).
    `party` hardens a director's / joint applicant's own profile (their documents only, director flow)."""
    if not party:
        single_applicant_director(s)
    if verified is None:
        return s
    if not party:
        if verified.credit_report is not None:
            s["bureauScore"] = verified.credit_report.get("score")
        s["bankConnected"] = verified.bank_connected
        if verified.bank_connected:
            s["bankConduct"] = verified.bank_conduct or "clean"
        if s.get("securityType") == "digital":
            s["digitalCollateral"] = collateral.summary(verified.collateral, s.get("loanType"), s.get("loanAmount"))
    s["payslips"] = list(verified.payslips)
    s["uploadedDocs"] = {k: True for k in verified.uploaded_kinds}
    if party:
        s["flowOverride"] = "director"
        return s
    parties = verified.parties
    for d in s.get("directors") or []:
        if not isinstance(d, dict) or d.get("isApplicant"):
            continue
        p = parties.get(str(d.get("id")))
        d["invite"] = {"status": p["status"], "progress": p["progress"], "summary": p.get("summary")} if p else None
    if isinstance(s.get("joint"), dict):
        p = parties.get("joint")
        s["joint"]["invite"] = {"status": p["status"], "progress": p["progress"]} if p else None
        s["joint"]["token"] = "server" if p else None
    return s


# ── engines ─────────────────────────────────────────────────────────────────
def input_hash(state: dict[str, Any], now: datetime) -> str:
    """Hash of a hardened state for the engine run on `now`'s day. The hardened state carries the server's
    pricing controls and quote log, so a change to either (or to any engine / policy / schema version,
    or the day) gives a new hash."""
    return sha256(canonical({"v": ENGINE_VERSION, "day": now.date().isoformat(), "state": state}))


def run_engines(state: dict[str, Any], now: datetime) -> tuple[dict[str, Any], float]:
    """Run the decision-of-record engines. Returns (JSON result, milliseconds)."""
    t0 = time.perf_counter()
    result = run_assessment(copy.deepcopy(state), now)
    return to_jsonable(result), (time.perf_counter() - t0) * 1000


def customer_view(a: dict[str, Any], state: dict[str, Any] | None = None) -> dict[str, Any]:
    """What the customer's browser receives — no internal policy detail or other people's data
    (app/services/customer_view.py)."""
    return _customer_view(a, state)


def summary(a: dict[str, Any], ms: float = 0) -> dict[str, Any]:
    """Assessment summary for dashboards (no personal data)."""
    best = a.get("best") or {}
    grade = (a.get("pricing") or {}).get("grade") or {}
    return {
        "status": (a.get("recommendation") or {}).get("status"),
        "grade": grade.get("id"),
        "matches": len(a.get("eligible") or []),
        "panel": len(a.get("results") or []),
        "bestLender": (best.get("lender") or {}).get("displayName"),
        "bestRate": (best.get("offer") or {}).get("rate"),
        "policyVersion": a.get("policyVersion"),
        "durationMs": round(ms, 2),
    }


def check_missing(screen: str, state: dict[str, Any], a: dict[str, Any]) -> None:
    """The screen's mandatory fields (same rules as the browser): 422 incomplete with what's missing."""
    missing = missing_for(screen, state, a)
    if missing:
        raise ApiError(422, "incomplete", "Some answers are still missing. Check the highlighted items and try again.", missing)


# ── sections ────────────────────────────────────────────────────────────────
def section_hash(data: dict[str, Any]) -> str:
    """A section's content hash (ignoring when it was captured): an unchanged section keeps its version."""
    return sha256(canonical({k: v for k, v in data.items() if k != "capturedAt"}))


def section_result(key: str, version: int, changed: bool) -> dict[str, Any]:
    return {"key": key, "label": SECTION_LABEL.get(key, key), "version": version, "changed": changed, "status": "saved"}


def validated(sections: list[dict[str, Any]]) -> list[dict[str, Any]]:
    errors = {s["key"]: e for s in sections if (e := validate_section(s))}
    if errors:
        raise ApiError(422, "invalid_section", "We couldn't save some of your answers. Check them and try again.", errors)
    return sections


# ── journey save / submit preconditions ────────────────────────────────────
def check_writable(status: str, state_version: int, expected_version: int | None) -> None:
    """A draft can be saved; `expected_version` (when sent) must be the saved stateVersion."""
    if status not in ("draft",):
        raise ApiError(409, "application_locked", "This application can no longer be changed. Contact us if something needs updating.")
    if expected_version is not None and expected_version != state_version:
        raise ApiError(412, "version_conflict", "This application was updated on another device. Reload the page to see the latest version.", {"current": state_version})


def check_submittable(status: str, has_state: bool) -> None:
    if status != "draft":
        raise ApiError(409, "already_submitted", "This application has already been submitted.")
    if not has_state:
        raise ApiError(409, "incomplete", "Your application isn't ready to submit yet. Complete each step, then try again.")


def check_submit_sections(loan_use: str | None, have: Iterable[str]) -> None:
    """Every section a submission needs is saved (business loans don't need applicant income)."""
    saved = set(have)
    must = [k for k in SUBMIT_REQUIRED if not (loan_use == "business" and k == "applicant.income")]
    if missing_secs := [SECTION_LABEL.get(k, k) for k in must if k not in saved]:
        raise ApiError(409, "incomplete", "Some parts of your application are still missing. Go back and complete them, then try again.", missing_secs)


# ── credit check ────────────────────────────────────────────────────────────
def credit_summary(report: dict[str, Any]) -> dict[str, Any]:
    """What the browser may see of a credit file: the score band, enquiry type and bureau."""
    return {"status": "completed", "scoreBand": report["scoreBand"], "enquiryType": report["enquiryType"], "bureau": report["bureau"]}


def credit_check_ready(consents: dict[str, Any] | None, personal: dict[str, Any] | None, *, force: bool) -> bool:
    """Consent and identity are saved (the saved consents / applicant.personal section data).
    False when not ready; with `force` (an explicit re-run) the reason is a 409 instead."""
    if consents is None or not consents.get("creditCheckConsent"):
        if force:
            raise ApiError(409, "consent_required", "We need your consent before we can do a credit check. Tick each declaration on the Privacy and consent step.")
        return False
    if personal is None:
        if force:
            raise ApiError(409, "identity_required", "Save your personal details first, then we can do the credit check.")
        return False
    return True


def credit_file_section(report: dict[str, Any]) -> dict[str, Any]:
    return {"key": "creditFile", "schemaVersion": AION_SCHEMA_VERSION, "data": report}


# ── Anika ───────────────────────────────────────────────────────────────────
def check_anika_topic(topic: str, has_state: bool) -> None:
    if topic not in ANIKA_TOPICS:
        raise ApiError(404, "not_found", "We couldn't find an explanation for that.")
    if not has_state:
        raise ApiError(409, "incomplete", "There's nothing for Anika to explain yet. Answer a few more questions, then try again.")


def anika_facts(view: dict[str, Any]) -> dict[str, Any]:
    """Customer-safe facts for Anika's explanation (from the customer view only)."""
    facts: dict[str, Any] = {
        "lenders": [
            {
                "name": c.get("displayName"),
                "rate": c.get("rateNum"),
                "comparisonRate": c.get("compNum"),
                "weeklyRepayment": round(c.get("weekly") or 0),
                "termMonths": c.get("term"),
            }
            for c in (view.get("cards") or [])[:3]
        ],
        "recommendation": (view.get("recommendation") or {}).get("status"),
    }
    if facts["lenders"]:
        facts.update(weeklyRepayment=facts["lenders"][0]["weeklyRepayment"], termMonths=facts["lenders"][0]["termMonths"])
    return facts
