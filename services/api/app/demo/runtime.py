"""
The Lumio API's customer-facing surface (and the staff routes the console uses), in memory, for a
preview build that runs inside a browser tab (apps/web `npm run build:demo`, Pyodide in a Web Worker).

    handle("PUT", "/v1/applications/LUM_…/journey", {"Authorization": "Bearer …"}, b'{"screen": …}')
        → (200, {"content-type": "application/json"}, b'{"stateVersion": 1, …}')

Everything that decides an outcome is the API's own code: the engines (app/engine), the journey
rules (app/services/journey_core.py), mandatory fields (app/validation), the Aion sections
(app/aion), the customer view, the party / document / access rules, the simulated bureau, the ABN
demo register and the LLM service's rules parser and templates (app/demo/llm.py). Requests and
responses are checked against contracts/api/openapi.json (app/demo/openapi.py). What differs
from the API: records live in this process only (no Postgres / Redis / storage, nothing sealed),
there is no rate limiting, invites send nothing (the token and code come back as in development),
and Anika has no model.

Routes live in app/demo/routes/*.py (one module per API router); docs/DEMO.md explains adding one.
"""

from __future__ import annotations

import copy
import json
import os
import secrets
import traceback
from collections import OrderedDict
from datetime import datetime, timedelta
from typing import Any

from app.aion.mapping import build_all_sections, build_section, sections_for_screen
from app.aion.schema import mask_pii
from app.core import access
from app.core.digest import sha256
from app.core.errors import ApiError, _body
from app.engine.assess import POLICY_VERSION
from app.engine.pricing.rate_policy import RATE_POLICY_VERSION
from app.services import abr_register, bureau, journey_core, party_rules, workflow_rules
from app.services.journey_core import Verified, customer_view, summary
from app.validation.requirements import valid_abn

from . import http, store
from .store import utcnow

TIMEZONE = "Australia/Sydney"
# The demo's staff sign-in (a manager, so pricing controls can be changed in the console).
DEMO_STAFF_TOKENS = "demo-staff:Demo Manager:manager"
MAX_UPLOAD_MB = 10
PARTY_LINK_TTL_DAYS = 7
CACHE_SIZE = 48


def engine_now() -> datetime:
    """'Now' for the engines: Australian wall-clock time, naive (app/core/clock.py). Falls back to the
    local clock when the time-zone database isn't available."""
    try:
        from zoneinfo import ZoneInfo

        return datetime.now(ZoneInfo(TIMEZONE)).replace(tzinfo=None)
    except Exception:  # noqa: BLE001 — no tz database (e.g. a bare Pyodide)
        return datetime.now()


def jsonable(v: Any) -> Any:
    """What a value reads back as after the API seals it (JSON, unknown types as strings)."""
    return json.loads(json.dumps(v, default=str))


def iso_z(d: datetime) -> str:
    return d.isoformat().replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(9)}"


class Runtime:
    """One in-memory Lumio API. `handle` is the whole interface."""

    def __init__(self, *, staff_tokens: str = DEMO_STAFF_TOKENS, now: Any = engine_now, production: bool = False):
        self.store = store.Store()
        self.staff_directory = access.staff_directory(staff_tokens)
        self.now = now  # engine time (naive Australian wall clock)
        self.production = production
        self._results: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._views: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._party_tokens: dict[str, tuple[str, str]] = {}  # token hash → (application id, ref)
        self._ids = 0

    # ── transport ───────────────────────────────────────────────────────
    def handle(self, method: str, path: str, headers: dict[str, str] | None = None, body: bytes | str | None = None) -> tuple[int, dict[str, str], bytes]:
        """One HTTP request → (status, headers, body bytes); never raises."""
        raw = body.encode() if isinstance(body, str) else (body or b"")
        method = method.upper()
        try:
            r, params, exists = http.match(method, path.split("?", 1)[0])
            if r is None:  # as Starlette answers (through the API's error envelope)
                return http.Response(405 if exists else 404, _body("http_error", "Method Not Allowed" if exists else "Not Found")).encode()
            req = http.parse_request(method, path, headers or {}, raw, r, params)
            if isinstance(req, http.Response):
                return req.encode()
            try:
                out = r.handler(self, req, **params)
            except ApiError as e:
                return http.error(e).encode()
            except http.InvalidRequest as e:
                return http.invalid(e.details).encode()
            return r.respond(out).encode()
        except Exception as e:  # noqa: BLE001 — a 500 like the API's, with the cause for the demo console
            traceback.print_exc()
            return http.Response(500, _body("internal_error", f"{type(e).__name__}: {e}")).encode()

    def next_id(self) -> int:
        self._ids += 1
        return self._ids

    # ── access (app/api/deps.py) ────────────────────────────────────────
    def applicant_app(self, req: http.Request, app_id: str) -> store.Application:
        app = self.store.applications.get(app_id)
        access.check_application(app, req.header("authorization"))
        assert app is not None
        return app

    def party_link(self, req: http.Request) -> tuple[store.Application, store.Party]:
        token_hash = access.check_party_token(req.header("x-party-token"))
        found = self._party_tokens.get(token_hash)
        p = None
        if found:
            p = self.store.applications[found[0]].parties.get(found[1])
            p = p if p is not None and p.token_hash == token_hash else None
        access.check_party_link(p, utcnow())
        assert p is not None and found is not None
        return self.store.applications[found[0]], p

    def party(self, req: http.Request) -> tuple[store.Application, store.Party]:
        app, p = self.party_link(req)
        access.check_portal_session(p, req.header("x-portal-session"), utcnow())
        return app, p

    def staff(self, req: http.Request) -> access.Staff:
        return access.check_staff(self.staff_directory, req.header("authorization"))

    # ── idempotent replies ─────────────────────────────────────────────
    def replay(self, scope: str, key: str | None) -> http.Response | None:
        hit = self.store.idempotent.get(f"{scope}:{key}") if key else None
        return http.Response(hit[0], hit[1], {"Idempotent-Replay": "true"}) if hit else None

    def remember(self, scope: str, key: str | None, status: int, body: Any) -> http.Response:
        """Like deps.remember: keep the reply for the Idempotency-Key and send it as is (a JSONResponse,
        so FastAPI doesn't pass it through the response model either)."""
        if key:
            self.store.idempotent[f"{scope}:{key}"] = (status, body)
        return http.Response(status, body)

    def audit(self, app_id: str | None, actor: str, action: str, ref: str | None = None, result: str | None = None, detail: Any = None) -> None:
        self.store.audit.append(store.AuditEvent(self.next_id(), app_id, actor, action, ref, result, jsonable(detail) if detail is not None else None))

    # ── server-owned context (journey.py) ──────────────────────────────
    def pricing_controls(self) -> dict[str, Any]:
        return dict(self.store.pricing) if self.store.pricing else journey_core.default_pricing_controls()

    def quote_log(self, limit: int = 500) -> list[dict[str, Any]]:
        rows = self.store.quotes[-limit:]
        return [{"key": q.key, "lender": q.lender, "predicted": q.predicted, "actual": q.actual, "grade": q.grade, "at": q.at.isoformat()} for q in rows]

    def latest_credit(self, app_id: str) -> store.CreditReport | None:
        reports = [c for c in self.store.credit_reports if c.application_id == app_id]
        return reports[-1] if reports else None

    def documents(self, app_id: str, party_ref: str | None = None) -> list[store.Document]:
        return [d for d in self.store.documents.values() if d.application_id == app_id and d.party_ref == party_ref]

    @staticmethod
    def payslips_from(docs: list[store.Document], owner: str = "primary") -> list[dict[str, Any]]:
        return [
            journey_core.payslip_entry(d.id, d.file_name, d.size, d.created_at.isoformat(), d.extracted)
            for d in docs
            if "payslip" in d.kind and d.owner == owner and d.extracted
        ]

    @staticmethod
    def verify_abn(abn: Any) -> dict[str, Any] | None:
        """app/services/abr.py in development without ABR_GUID: the fictional demo register."""
        return abr_register.demo_facts(abn) if valid_abn(abr_register.clean(abn)) else None

    def verified(self, app: store.Application, party: store.Party | None) -> Verified:
        docs = self.documents(app.id, party.ref if party else None)
        if party is not None:
            return Verified(payslips=self.payslips_from(docs), uploaded_kinds=[d.kind for d in docs])
        credit = self.latest_credit(app.id)
        return Verified(
            payslips=self.payslips_from(docs),
            uploaded_kinds=[d.kind for d in docs],
            credit_report=credit.report if credit else None,
            bank_connected=app.bank_connected,
            bank_conduct=app.bank_conduct,
            parties={p.ref: {"status": p.status, "progress": p.progress, "summary": p.summary} for p in app.parties.values()},
            collateral=app.collateral,
        )

    def harden(self, app: store.Application | None, state: dict[str, Any], *, party: store.Party | None = None) -> dict[str, Any]:
        s = journey_core.harden_start(state, self.pricing_controls(), self.quote_log())
        abn = journey_core.abn_to_verify(s)
        if abn is not None:
            journey_core.apply_abn_facts(s, self.verify_abn(abn))
        return journey_core.harden_finish(s, self.verified(app, party) if app is not None else None, party=party is not None)

    # ── engines (cached like the API's Redis cache, in memory) ─────────
    @staticmethod
    def _remember(cache: OrderedDict[str, Any], key: str, value: Any) -> None:
        cache[key] = value
        cache.move_to_end(key)
        while len(cache) > CACHE_SIZE:
            cache.popitem(last=False)

    def run(self, state: dict[str, Any], now: datetime, *, use_cache: bool = True) -> tuple[dict[str, Any], float, str, bool]:
        """(result, ms, input hash, cached)."""
        h = journey_core.input_hash(state, now)
        if use_cache and h in self._results:
            self._results.move_to_end(h)
            return copy.deepcopy(self._results[h]), 0.0, h, True
        result, ms = journey_core.run_engines(state, now)
        self._remember(self._results, h, copy.deepcopy(result))
        return result, ms, h, False

    def assess(self, state: dict[str, Any], now: datetime, *, use_cache: bool = True) -> tuple[dict[str, Any], float, str]:
        a, ms, h, _ = self.run(state, now, use_cache=use_cache)
        return a, ms, h

    def estimate_view(self, state: dict[str, Any], now: datetime) -> tuple[dict[str, Any], bool]:
        h = journey_core.input_hash(state, now)
        if h in self._views:
            return copy.deepcopy(self._views[h]), True
        result, _ = journey_core.run_engines(state, now)
        view = customer_view(result, state)
        self._remember(self._views, h, copy.deepcopy(view))
        return view, False

    # ── sections ────────────────────────────────────────────────────────
    def upsert_section(self, app: store.Application, sec: dict[str, Any], now_iso: str, actor: str = "applicant") -> dict[str, Any]:
        key, data = sec["key"], jsonable(sec["data"])
        h = journey_core.section_hash(sec["data"])
        cur = app.sections.get(key)
        if cur is not None and cur.data_hash == h:
            return journey_core.section_result(key, cur.version, False)
        version = (cur.version if cur else 0) + 1
        if cur is None:
            app.sections[key] = store.Section(key, version, sec["schemaVersion"], h, data)
        else:
            cur.version, cur.schema_version, cur.data_hash, cur.data, cur.received_at = version, sec["schemaVersion"], h, data, utcnow()
        self.audit(app.id, actor, "section.saved", key, str(version), {"capturedAt": now_iso, "preview": mask_pii(data)})
        return journey_core.section_result(key, version, True)

    def rebuild_sections(self, app: store.Application, keys: list[str], now: datetime, actor: str = "api") -> list[dict[str, Any]]:
        if not app.state:
            return []
        state = self.harden(app, app.state)
        a, _, _ = self.assess(state, now)
        built = [s for k in keys if (s := build_section(k, state, a, now))]
        now_iso = iso_z(utcnow())
        return [self.upsert_section(app, s, now_iso, actor=actor) for s in journey_core.validated(built)]

    # ── credit check ────────────────────────────────────────────────────
    def maybe_credit_check(self, app: store.Application, *, force: bool = False) -> dict[str, Any] | None:
        existing = self.latest_credit(app.id)
        if existing is not None and not force:
            return journey_core.credit_summary(existing.report)
        consents, personal = app.sections.get("consents"), app.sections.get("applicant.personal")
        if not journey_core.credit_check_ready(consents.data if consents else None, personal.data if personal else None, force=force):
            return None
        assert personal is not None
        report = jsonable(bureau._simulated(personal.data))  # the simulated bureau (BUREAU_PROVIDER=simulated)
        self.store.credit_reports.append(store.CreditReport(new_id("cr"), app.id, report))
        app.credit_score_band = report["scoreBand"]
        self.upsert_section(app, journey_core.credit_file_section(report), report["retrievedAt"], actor="api")
        self.audit(app.id, "api", "credit.pulled", report["reportRef"], report["enquiryType"])
        return journey_core.credit_summary(report)

    # ── journey save / submit ───────────────────────────────────────────
    def _record(self, app: store.Application, kind: str, a: dict[str, Any], input_hash: str, ms: float, summary_: dict[str, Any]) -> store.AssessmentRecord:
        rec = store.AssessmentRecord(
            self.next_id(), app.id, kind, app.state_version, a.get("policyVersion") or POLICY_VERSION, RATE_POLICY_VERSION, input_hash, summary_, a, ms
        )
        self.store.records.append(rec)
        return rec

    def save_journey(self, app: store.Application, screen: str, wire_state: dict[str, Any], now: datetime, expected_version: int | None) -> dict[str, Any]:
        journey_core.check_writable(app.status, app.state_version, expected_version)
        state = self.harden(app, wire_state)
        a, ms, input_hash = self.assess(state, now)
        journey_core.check_missing(screen, state, a)

        sections = journey_core.validated(sections_for_screen(screen, state, a, now))
        app.state = jsonable(wire_state)
        app.state_version += 1
        app.current_screen = screen
        app.loan_use = wire_state.get("loanUse") or app.loan_use
        app.product = wire_state.get("loanType") or app.product
        app.selected_lender_id = wire_state.get("selectedLender") or app.selected_lender_id
        app.updated_at = utcnow()
        now_iso = iso_z(utcnow())
        results = [self.upsert_section(app, s, now_iso) for s in sections]

        credit = None
        if screen == "privacy":
            credit = self.maybe_credit_check(app)
            if credit is not None:  # score changes pricing — re-run with it
                state = self.harden(app, wire_state)
                a, ms, input_hash = self.assess(state, now)

        app.assessment_summary = summary(a, ms)
        if screen in ("summary", "lenders"):
            self._record(app, "screen", a, input_hash, ms, app.assessment_summary)
        return {"stateVersion": app.state_version, "sections": results, "credit": credit, "assessment": customer_view(a, state)}

    def queue_if_documents_ready(self, app, now, state=None, assessment=None):
        if app.status != "submitted" or app.stage is not None:
            return
        state = state if state is not None else self.harden(app, app.state or {})
        if assessment is None:
            assessment, _, _ = self.assess(state, now)
        docs = self.documents(app.id)
        kinds = {d.kind for d in docs if d.owner == "primary"}
        required = {"licence", "licence_back", "medicare"}
        living = state.get("livingStatus")
        income = set(state.get("incomeTypes") or [])
        commercial = state.get("loanUse") == "business"
        if state.get("residency") == "visa":
            required.add("visa_document")
        if living in ("rent---agent", "rent---private"):
            required.add("lease")
        if living in ("owner", "mortgage") or bool((state.get("assets") or {}).get("realestate")) or ("rental" in income and not commercial):
            required.add("rates")
        for kind in state.get("employmentTypes") or []:
            jobs = (state.get("empHistory") or {}).get(kind) or []
            if kind in ("full-time", "part-time", "casual", "contract") and jobs:
                job = jobs[0]
                years, months = job.get("years"), job.get("months")
                if job.get("employer") and (years not in ("", None) or months not in ("", None)):
                    try:
                        if float(years or 0) * 12 + float(months or 0) < 6:
                            required.add("emp_letter")
                    except (TypeError, ValueError):
                        pass
        if commercial:
            business = assessment.get("business") or {}
            profile = business.get("profile") or {}
            fin = profile.get("financials") or {}
            path = ((business.get("svc") or {}).get("docPath") or {}).get("id", "full")
            if path != "low":
                required.add("biz_bank_statements")
            required.update({"biz_declaration"} if not fin.get("provided") and path != "full" else {"biz_financials", "biz_tax_return"})
            if profile.get("gstRegistered"):
                required.add("biz_bas")
            if (fin.get("atoDebt") or 0) > 0:
                required.add("biz_ato_statement")
            if state.get("loanType") == "equipment":
                required.add("biz_tax_invoice")
            if profile.get("structure") == "trust" or ((state.get("business") or {}).get("trustName") or "").strip():
                required.add("biz_trust_deed")
        else:
            evidence = {"rental": {"landlord_lease"}, "investment": {"investment_stmt"},
                        "family": {"centrelink_family"}, "pension": {"pension_stmt"},
                        "child": {"child_support_agreement"}, "super": {"super_stmt"},
                        "selfemployed": {"bas_stmts", "business_bank"}, "other": {"other_income_evidence"}}
            for source in income:
                required.update(evidence.get(source, set()))
            if "wage" in income and sum(d.kind == "payslips" and d.owner == "primary" for d in docs) < 2:
                return
            if state.get("partnerSupport") and state.get("relationshipStatus") in ("married", "defacto"):
                if not any(d.kind == "partner_payslips" for d in docs):
                    return
        if required <= kinds:
            workflow_rules.enter_queue(app, now)

    def submit(self, app: store.Application, now: datetime, selected_lender_id: str | None) -> dict[str, Any]:
        journey_core.check_submittable(app.status, app.state is not None)
        assert app.state is not None
        wire_state = app.state
        state = self.harden(app, wire_state)
        a, ms, input_hash = self.assess(state, now, use_cache=False)
        journey_core.check_missing("lenders", state, a)
        journey_core.check_missing("digitalsecurity", state, a)  # skipped unless digital currency secures the loan
        now_iso = iso_z(utcnow())
        for s in journey_core.validated(build_all_sections(state, a, now)):
            self.upsert_section(app, s, now_iso)
        have = {k: s.version for k, s in app.sections.items()}
        journey_core.check_submit_sections(app.loan_use, have)

        selected = selected_lender_id or wire_state.get("selectedLender")
        card = next((c for c in a.get("cards") or [] if c.get("id") == selected), None)
        record = self._record(app, "submit", a, input_hash, ms, summary(a, ms))
        submitted_at = utcnow()
        app.status, app.submitted_at, app.selected_lender_id = "submitted", submitted_at, selected
        app.assessment_summary = record.summary
        self.queue_if_documents_ready(app, submitted_at, state, a)
        self.audit(
            app.id,
            "applicant",
            "application.submitted",
            str(record.id),
            selected,
            {
                "stage": app.stage,
                "sectionVersions": have,
                "recommendation": (a.get("recommendation") or {}).get("status"),
                "riskGrade": record.summary.get("grade"),
                "selectedOffer": {k: card.get(k) for k in ("rateNum", "compNum", "weekly", "principal", "term", "brokerageNum")} if card else None,
            },
        )
        return {"status": "submitted", "decisionRecord": record.id, "assessment": customer_view(a, state)}

    # ── parties (parties.py) ────────────────────────────────────────────
    def invite(self, app: store.Application, *, ref: str, kind: str, name: str | None, email: str | None, mobile: str | None) -> tuple[store.Party, str, str]:
        party = app.parties.get(ref)
        party_rules.check_invitable(party.status if party is not None else None)
        token, code = secrets.token_urlsafe(32), party_rules.new_code()
        contact = {"name": name, "email": email, "mobile": mobile}
        expires = utcnow() + timedelta(days=PARTY_LINK_TTL_DAYS)
        if party is None:
            party = store.Party(app.id, ref, kind, contact, sha256(token), expires)
            app.parties[ref] = party
        else:
            self._party_tokens.pop(party.token_hash, None)
            party.kind, party.contact, party.token_hash, party.token_expires_at = kind, contact, sha256(token), expires
            party.session_hash = party.session_expires_at = None
        party.otp_hash, party.otp_attempts = party_rules.otp_hash(token, code), 0
        self._party_tokens[party.token_hash] = (app.id, ref)
        self.audit(app.id, "applicant", "party.invited", ref, kind)
        return party, token, code

    def save_party_journey(
        self, app: store.Application, party: store.Party, screen: str, wire_state: dict[str, Any], now: datetime, expected_version: int | None
    ) -> dict[str, Any]:
        party_rules.check_save(party.status, party.state_version, expected_version, screen)
        state = self.harden(app, wire_state, party=party)
        a, _, _ = self.assess(state, now)
        journey_core.check_missing(screen, state, a)

        party.state = jsonable(wire_state)
        party.state_version += 1
        party.progress = party_rules.progress(state, screen)
        party.status = "in_progress"
        out: dict[str, Any] = {"stateVersion": party.state_version, "status": party.status, "progress": party.progress}
        if screen == "privacy":
            sections = [s for k in journey_core.PARTY_SECTIONS if (s := build_section(k, state, a, now))]
            journey_core.validated(sections)
            party.status, party.progress, party.completed_at = "completed", 100, utcnow()
            party.summary = party_rules.summary(state, now)
            party.sections = jsonable(sections)
            self.audit(app.id, f"party:{party.ref}", "party.completed", party.ref, party.kind)
            # The main application's directors / household sections carry this person's status.
            self.rebuild_sections(app, ["directors", "household"], now)
            out.update(status="completed", progress=100)
        return out


_default: Runtime | None = None


def runtime() -> Runtime:
    global _default
    if _default is None:
        _default = Runtime(staff_tokens=os.environ.get("LUMIO_DEMO_STAFF_TOKENS", DEMO_STAFF_TOKENS))
    return _default


def reset() -> None:
    """Forget everything (the demo's "Reset demo")."""
    global _default
    _default = None


def handle(method: str, path: str, headers: dict[str, str] | None = None, body: bytes | str | None = None) -> tuple[int, dict[str, str], bytes]:
    """The demo API: one request in, (status, headers, body) out."""
    from . import routes  # noqa: F401 — registers every route

    return runtime().handle(method, path, headers, body)
