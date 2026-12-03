"""
Journey intake — the heart of the API.

The browser sends the customer's raw answers (wire format, apps/web/src/integrations/wire.ts)
each time they press Continue. From those answers the API:

  1. hardens the state: fields the customer must not control are replaced with
     server-owned values (pricing controls, credit score, verified payslips and
     bank data, director/joint status, rate-calibration quotes);
  2. runs the Python engines (decision of record), cached in Redis;
  3. enforces the screen's mandatory fields (same rules as the browser);
  4. builds that screen's application sections (the canonical data model the
     Aion staff workspace reads), validates them and saves a new version of
     each one that changed — Postgres is the system of record;
  5. runs the credit check once the customer consents.

On submit the decision of record is stored and the application joins the
credit queue (stage `new`, app/services/workflow.py).

The rules themselves (hardening, engines, mandatory fields, section versions, preconditions)
are pure functions in app/services/journey_core.py, shared with the in-browser demo runtime
(app/demo); this module gathers the server-owned context and persists the results.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import anyio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.aion.mapping import build_all_sections, build_section, sections_for_screen
from app.aion.schema import mask_pii
from app.core import cache
from app.core.config import get_settings
from app.core.security import new_id, open_sealed, seal
from app.db.models import Application, AssessmentRecord, CreditReport, Document, Party, PricingControls, QuoteLog, Section
from app.engine.assess import POLICY_VERSION
from app.engine.pricing.rate_policy import RATE_POLICY_VERSION
from app.services import abr, bureau, journey_core, workflow
from app.services import collateral as collateral_store
from app.services.audit import audit
from app.services.journey_core import (
    ABR_FACTS,
    ENGINE_VERSION,
    PARTY_SECTIONS,
    SERVER_OWNED,
    SUBMIT_REQUIRED,
    Verified,
    customer_view,
    single_applicant_director,
    summary,
)
from app.services.journey_core import validated as _validated

__all__ = [
    "ABR_FACTS", "ENGINE_VERSION", "PARTY_SECTIONS", "SERVER_OWNED", "SUBMIT_REQUIRED", "Assessed", "assess", "assessment_key",
    "customer_view", "documents", "estimate_view", "harden", "latest_credit", "maybe_credit_check", "payslips_from", "pricing_controls",
    "quote_log", "rebuild_sections", "run", "save_journey", "single_applicant_director", "submit", "summary", "upsert_section",
    "verify_business",
]  # fmt: skip


# ── server-owned context ────────────────────────────────────────────────────
async def pricing_controls(session: AsyncSession) -> dict[str, Any]:
    row = await session.get(PricingControls, 1)
    if row is None:
        return journey_core.default_pricing_controls()
    return {
        "brokerage": row.brokerage,
        "rateFlex": row.rate_flex,
        "brokerageLocked": row.brokerage_locked,
        "rateFlexLocked": row.rate_flex_locked,
    }


async def quote_log(session: AsyncSession, limit: int = 500) -> list[dict[str, Any]]:
    rows = (await session.execute(select(QuoteLog).order_by(QuoteLog.id.desc()).limit(limit))).scalars().all()
    return [
        {"key": q.key, "lender": q.lender, "predicted": q.predicted, "actual": q.actual, "grade": q.grade, "at": q.at.isoformat()}
        for q in reversed(rows)
    ]


async def latest_credit(session: AsyncSession, app_id: str) -> CreditReport | None:
    return (
        await session.execute(
            select(CreditReport).where(CreditReport.application_id == app_id).order_by(CreditReport.retrieved_at.desc()).limit(1)
        )
    ).scalar_one_or_none()


async def documents(session: AsyncSession, app_id: str, party_ref: str | None = None) -> list[Document]:
    q = (
        select(Document)
        .where(
            Document.application_id == app_id, Document.party_ref.is_(party_ref) if party_ref is None else Document.party_ref == party_ref
        )
        .order_by(Document.created_at)
    )
    return list((await session.execute(q)).scalars().all())


def payslips_from(docs: list[Document], owner: str = "primary") -> list[dict[str, Any]]:
    """Server-extracted payslips in the shape the engines expect (state.payslips)."""
    return [
        journey_core.payslip_entry(d.id, d.file_name, d.size, d.created_at.isoformat(), open_sealed(d.extracted_sealed, aad=d.application_id))
        for d in docs
        if "payslip" in d.kind and d.owner == owner and d.extracted_sealed
    ]


async def verify_business(s: dict[str, Any]) -> None:
    """Replace the browser's ABR facts with the server's ABN verification (app/services/abr.py).
    Verified: status, entity name, registration dates and GST come from the register and
    lookupSource is "abr" ("demo" in development). Otherwise the ABR facts are stripped and the
    business is "unverified": the engines treat ABN age / status as unknown (a pending condition).
    The customer's declared entity name and structure are kept for an unverified ABN."""
    abn = journey_core.abn_to_verify(s)
    if abn is not None:
        journey_core.apply_abn_facts(s, await abr.verify(abn))


async def _verified(session: AsyncSession, app: Application, party: Party | None) -> Verified:
    """The application's verified data from the record (a party: only their own documents)."""
    docs = await documents(session, app.id, party.ref if party else None)
    if party is not None:
        return Verified(payslips=payslips_from(docs), uploaded_kinds=[d.kind for d in docs])
    credit = await latest_credit(session, app.id)
    return Verified(
        payslips=payslips_from(docs),
        uploaded_kinds=[d.kind for d in docs],
        credit_report=open_sealed(credit.report_sealed, aad=app.id) if credit is not None else None,
        bank_connected=app.bank_connected,
        bank_conduct=app.bank_conduct,
        parties={p.ref: {"status": p.status, "progress": p.progress, "summary": p.summary} for p in app.parties},
        collateral=collateral_store.load(app) if app.collateral_sealed else None,
    )


async def harden(session: AsyncSession, app: Application | None, state: dict[str, Any], *, party: Party | None = None) -> dict[str, Any]:
    """Replace customer-controlled verification/pricing fields with server-owned values
    (journey_core.harden_start / apply_abn_facts / harden_finish)."""
    s = journey_core.harden_start(state, await pricing_controls(session), await quote_log(session))
    await verify_business(s)
    # app None: anonymous estimate, nothing verified yet
    verified = await _verified(session, app, party) if app is not None else None
    return journey_core.harden_finish(s, verified, party=party is not None)


# ── engines ─────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Assessed:
    """One engine run: the JSON result, how long the engines took (0 on a cache hit), the input hash."""

    result: dict[str, Any]
    ms: float
    input_hash: str
    cached: bool


def assessment_key(state: dict[str, Any], now: datetime) -> tuple[str, str]:
    """Cache key for a hardened state. The hardened state carries the server's pricing controls and
    quote log, so a change to either (or to any engine / policy / schema version, or the day) misses."""
    input_hash = journey_core.input_hash(state, now)
    return f"assess:{input_hash}", input_hash


async def _cache_get(key: str) -> Any | None:
    """A sealed cache entry (assessments carry personal and credit data — never stored in the clear)."""
    hit = await cache.get_json(key)
    if not isinstance(hit, str):
        return None
    try:
        return open_sealed(hit, aad=key)
    except (ValueError, KeyError):  # unknown key id / corrupt entry → treat as a miss
        return None


async def _cache_set(key: str, value: Any, ttl_s: int) -> None:
    await cache.set_json(key, seal(value, aad=key), ttl_s)


async def _engines(state: dict[str, Any], now: datetime) -> tuple[dict[str, Any], float]:
    return await anyio.to_thread.run_sync(journey_core.run_engines, state, now)


async def run(state: dict[str, Any], now: datetime, *, use_cache: bool = True, ttl_s: int | None = None) -> Assessed:
    """Run the decision-of-record engines (off the event loop), cached in Redis by input hash
    (`ttl_s`, default ASSESSMENT_CACHE_TTL_S; the staff console uses the shorter ESTIMATE_CACHE_TTL_S).
    The full assessment is sealed (app.core.security.seal) before it is cached."""
    key, input_hash = assessment_key(state, now)
    if use_cache:
        hit = await _cache_get(key)
        if hit is not None:
            return Assessed(hit, 0.0, input_hash, True)
    result, ms = await _engines(state, now)
    await _cache_set(key, result, ttl_s or get_settings().assessment_cache_ttl_s)
    return Assessed(result, ms, input_hash, False)


async def estimate_view(state: dict[str, Any], now: datetime, *, ttl_s: int | None = None) -> tuple[dict[str, Any], bool]:
    """A live estimate for the customer: only the customer projection is cached (sealed — it still
    holds the customer's own answers), never the full staff assessment. Returns (view, cached)."""
    key, _ = assessment_key(state, now)
    key = f"estimate:{key.removeprefix('assess:')}"
    hit = await _cache_get(key)
    if hit is not None:
        return hit, True
    result, _ = await _engines(state, now)
    view = customer_view(result, state)
    await _cache_set(key, view, ttl_s or get_settings().estimate_cache_ttl_s)
    return view, False


async def assess(state: dict[str, Any], now: datetime, *, use_cache: bool = True) -> tuple[dict[str, Any], float, str]:
    r = await run(state, now, use_cache=use_cache)
    return r.result, r.ms, r.input_hash


# ── sections ────────────────────────────────────────────────────────────────
async def upsert_section(
    session: AsyncSession, app: Application, sec: dict[str, Any], now_iso: str, actor: str = "applicant"
) -> dict[str, Any]:
    key, data = sec["key"], sec["data"]
    h = journey_core.section_hash(data)
    cur = await session.get(Section, (app.id, key))
    if cur is not None and cur.data_hash == h:
        return journey_core.section_result(key, cur.version, False)
    version = (cur.version if cur else 0) + 1
    if cur is None:
        cur = Section(
            application_id=app.id,
            key=key,
            version=version,
            schema_version=sec["schemaVersion"],
            data_hash=h,
            data_sealed=seal(data, aad=app.id),
        )
        session.add(cur)
    else:
        cur.version, cur.schema_version, cur.data_hash = version, sec["schemaVersion"], h
        cur.data_sealed = seal(data, aad=app.id)
        cur.received_at = datetime.now(UTC)
    audit(
        session,
        app_id=app.id,
        actor=actor,
        action="section.saved",
        ref=key,
        result=str(version),
        detail={"capturedAt": now_iso, "preview": mask_pii(data)},
    )
    return journey_core.section_result(key, version, True)


# ── credit check ────────────────────────────────────────────────────────────
async def maybe_credit_check(session: AsyncSession, app: Application, *, force: bool = False) -> dict[str, Any] | None:
    """Pull the credit file once consent + identity are saved. Returns {status, scoreBand, ...} or None."""
    existing = await latest_credit(session, app.id)
    if existing is not None and not force:
        return {"status": "completed", "scoreBand": existing.score_band, "enquiryType": existing.enquiry_type, "bureau": existing.bureau}
    consents = await session.get(Section, (app.id, "consents"))
    personal = await session.get(Section, (app.id, "applicant.personal"))
    consents_data = open_sealed(consents.data_sealed, aad=app.id) if consents is not None else None
    personal_data = open_sealed(personal.data_sealed, aad=app.id) if personal is not None else None
    if not journey_core.credit_check_ready(consents_data, personal_data, force=force):
        return None
    assert personal_data is not None
    report = await bureau.pull_credit_file(personal_data)
    session.add(
        CreditReport(
            id=new_id("cr"),
            application_id=app.id,
            bureau=report["bureau"],
            enquiry_type=report["enquiryType"],
            score_band=report["scoreBand"],
            report_ref=report["reportRef"],
            report_sealed=seal(report, aad=app.id),
        )
    )
    app.credit_score_band = report["scoreBand"]
    await upsert_section(session, app, journey_core.credit_file_section(report), report["retrievedAt"], actor="api")
    audit(session, app_id=app.id, actor="api", action="credit.pulled", ref=report["reportRef"], result=report["enquiryType"])
    return journey_core.credit_summary(report)


# ── journey save ────────────────────────────────────────────────────────────
async def save_journey(
    session: AsyncSession, app: Application, screen: str, wire_state: dict[str, Any], now: datetime, expected_version: int | None = None
) -> dict[str, Any]:
    journey_core.check_writable(app.status, app.state_version, expected_version)

    state = await harden(session, app, wire_state)
    a, ms, input_hash = await assess(state, now)
    journey_core.check_missing(screen, state, a)

    sections = _validated(sections_for_screen(screen, state, a, now))
    app.state_sealed = seal(wire_state, aad=app.id)
    app.state_version += 1
    app.current_screen = screen
    app.loan_use = wire_state.get("loanUse") or app.loan_use
    app.product = wire_state.get("loanType") or app.product
    app.selected_lender_id = wire_state.get("selectedLender") or app.selected_lender_id
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    results = [await upsert_section(session, app, s, now_iso) for s in sections]

    credit = None
    if screen == "privacy":
        credit = await maybe_credit_check(session, app)
        if credit is not None:  # score changes pricing — re-run with it
            state = await harden(session, app, wire_state)
            a, ms, input_hash = await assess(state, now)

    app.assessment_summary = summary(a, ms)
    if screen in ("summary", "lenders"):
        session.add(
            AssessmentRecord(
                application_id=app.id,
                kind="screen",
                state_version=app.state_version,
                policy_version=a.get("policyVersion") or POLICY_VERSION,
                rate_policy_version=RATE_POLICY_VERSION,
                input_hash=input_hash,
                summary=app.assessment_summary,
                result_sealed=seal(a, aad=app.id),
                duration_ms=ms,
            )
        )
    return {"stateVersion": app.state_version, "sections": results, "credit": credit, "assessment": customer_view(a, state)}


async def rebuild_sections(
    session: AsyncSession, app: Application, keys: list[str], now: datetime, actor: str = "api"
) -> list[dict[str, Any]]:
    """Recompute specific sections from the stored state (e.g. after a director finishes their profile)."""
    if not app.state_sealed:
        return []
    state = await harden(session, app, open_sealed(app.state_sealed, aad=app.id))
    a, _, _ = await assess(state, now)
    built = [s for k in keys if (s := build_section(k, state, a, now))]
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    return [await upsert_section(session, app, s, now_iso, actor=actor) for s in _validated(built)]


# ── submit ──────────────────────────────────────────────────────────────────
async def submit(session: AsyncSession, app: Application, now: datetime, selected_lender_id: str | None) -> dict[str, Any]:
    journey_core.check_submittable(app.status, bool(app.state_sealed))
    assert app.state_sealed is not None
    wire_state = open_sealed(app.state_sealed, aad=app.id)
    state = await harden(session, app, wire_state)
    a, ms, input_hash = await assess(state, now, use_cache=False)
    journey_core.check_missing("lenders", state, a)

    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    for s in _validated(build_all_sections(state, a, now)):
        await upsert_section(session, app, s, now_iso)
    await session.flush()
    have = {s.key: s.version for s in (await session.execute(select(Section).where(Section.application_id == app.id))).scalars()}
    journey_core.check_submit_sections(app.loan_use, have)

    selected = selected_lender_id or wire_state.get("selectedLender")
    card = next((c for c in a.get("cards") or [] if c.get("id") == selected), None)
    record = AssessmentRecord(
        application_id=app.id,
        kind="submit",
        state_version=app.state_version,
        policy_version=a.get("policyVersion") or POLICY_VERSION,
        rate_policy_version=RATE_POLICY_VERSION,
        input_hash=input_hash,
        summary=summary(a, ms),
        result_sealed=seal(a, aad=app.id),
        duration_ms=ms,
    )
    session.add(record)
    await session.flush()
    submitted_at = datetime.now(UTC)
    app.status, app.submitted_at, app.selected_lender_id = "submitted", submitted_at, selected
    app.assessment_summary = record.summary
    workflow.enter_queue(app, submitted_at)
    audit(
        session,
        app_id=app.id,
        actor="applicant",
        action="application.submitted",
        ref=str(record.id),
        result=selected,
        detail={
            "stage": app.stage,
            "sectionVersions": have,
            "recommendation": (a.get("recommendation") or {}).get("status"),
            "riskGrade": record.summary.get("grade"),
            "selectedOffer": {k: card.get(k) for k in ("rateNum", "compNum", "weekly", "principal", "term", "brokerageNum")}
            if card
            else None,
        },
    )
    return {"status": "submitted", "decisionRecord": record.id, "assessment": customer_view(a, state)}
