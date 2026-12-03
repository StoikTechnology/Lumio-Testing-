"""Identity checks before approval: KYC for every person on the application and KYB for a business,
with OrigoID (Stoik Technology). The journey's "Verify your identity" step starts each person's check;
the customer can submit while checks are pending, but the application can't be approved until every
person is verified (approve_gate, used by the staff workflow).

Record (applications.identity_sealed):
    {"people": {personId: {"name", "role", "status", "verificationId", "url", "checks", "updatedAt"}},
     "business": {"status", "checks", "updatedAt"} | None}
Statuses: not_started → pending → verified | review | failed. "review" is a referral (a possible PEP or
sanctions match, or a check a person must look at); only an admin can approve past a referral.

Providers (IDENTITY_PROVIDER):
  simulated  no one is contacted; a check stays pending until POST …/identity/simulate (development,
             test, demo, staging) chooses an outcome.
  origoid    OrigoID's API (ORIGOID_API_URL, ORIGOID_API_KEY). Results arrive on the signed webhook
             POST /v1/webhooks/origoid (ORIGOID_WEBHOOK_SECRET, HMAC SHA-256, 5 minute tolerance,
             each event once).

OrigoID API contract this adapter expects (agree it with the OrigoID team before go live):
  POST {url}/v1/verifications  {"reference", "person": {"firstName", "lastName", "email", "mobile"},
                                "role", "redirectUrl", "notify": send the link by SMS and email}
       → 201 {"id", "url", "status"}
  POST {url}/v1/business-checks {"reference", "abn", "acn", "name"} → 201 {"id", "status", "checks"}
  Webhook body: {"id": eventId, "type": "verification.completed" | "business_check.completed",
                 "data": {"id", "reference", "status": "pass" | "refer" | "fail", "checks": [{"name", "result"}]}}
  Header: OrigoID-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
"""

from __future__ import annotations

import hashlib
import hmac
import time
from datetime import UTC, datetime
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import new_id, open_sealed, seal
from app.db.models import Application

STATUSES = ("not_started", "pending", "verified", "review", "failed")
RESULT_STATUS = {"pass": "verified", "refer": "review", "fail": "failed"}
SIGNATURE_TOLERANCE_S = 300
TIMEOUT = httpx.Timeout(10.0, connect=4.0)
CUSTOMER_CHECKS = {"document", "face", "liveness", "dvs", "watchlist", "abn", "acn", "gst", "sanctions"}


def load(app: Application) -> dict[str, Any]:
    if not app.identity_sealed:
        return {"people": {}, "business": None}
    return open_sealed(app.identity_sealed, aad=app.id)


def save(app: Application, record: dict[str, Any]) -> None:
    app.identity_sealed = seal(record, aad=app.id)


def _now() -> str:
    return datetime.now(UTC).isoformat()


# ── who has to verify ──────────────────────────────────────────────────────────
def people_for(app: Application, state: dict[str, Any]) -> list[dict[str, Any]]:
    """The applicant, a joint applicant, or for a business every director (owners of 25% or more are
    beneficial owners). Ids are stable so a person's check survives answer edits."""
    out = [{"id": "applicant", "name": " ".join(x for x in (state.get("firstName"), state.get("lastName")) if x) or "Applicant",
            "role": "Applicant", "email": state.get("email"), "mobile": state.get("mobile")}]
    for p in app.parties:
        c = open_sealed(p.contact_sealed, aad=app.id) if p.contact_sealed else {}
        role = "Joint applicant" if p.kind == "joint" else "Director"
        out.append({"id": f"party:{p.ref}", "name": c.get("name") or role, "role": role, "email": c.get("email"), "mobile": c.get("mobile")})
    for d in state.get("directors") or []:
        if isinstance(d, dict) and float(d.get("ownership") or 0) >= 25 and not d.get("isApplicant"):
            pid = f"owner:{d.get('id') or d.get('name')}"
            if not any(x["id"] == pid for x in out):
                out.append({"id": pid, "name": d.get("name") or "Beneficial owner", "role": "Beneficial owner",
                            "email": d.get("email"), "mobile": d.get("mobile")})
    return out


def is_business(state: dict[str, Any]) -> bool:
    return str(state.get("loanUse") or "") == "business" or str(state.get("loanType") or "").startswith("biz")


# ── the customer's view (status only: never a match score, list name or reason) ──────
def view(app: Application, state: dict[str, Any]) -> dict[str, Any]:
    record = load(app)
    people = []
    for p in people_for(app, state):
        r = record["people"].get(p["id"]) or {}
        people.append({"id": p["id"], "name": p["name"], "role": p["role"], "status": r.get("status", "not_started"),
                       "url": r.get("url") if r.get("status") == "pending" else None, "updatedAt": r.get("updatedAt"),
                       "checks": [c for c in r.get("checks") or [] if c.get("name") in CUSTOMER_CHECKS and c.get("result") == "pass"]})
    business = None
    if is_business(state):
        b = record.get("business") or {}
        business = {"status": b.get("status", "not_started"), "updatedAt": b.get("updatedAt")}
    statuses = [p["status"] for p in people] + ([business["status"]] if business else [])
    overall = ("verified" if all(s == "verified" for s in statuses) else "failed" if "failed" in statuses
               else "review" if "review" in statuses else "not_started" if all(s == "not_started" for s in statuses) else "pending")
    return {"status": overall, "people": people, "business": business, "provider": get_settings().identity_provider}


def approve_gate(app: Application, state: dict[str, Any], role: str) -> None:
    """Approval needs every identity verified. A referral (review) can be approved only by an admin
    (compliance), after they've looked at it; a failure can't be approved."""
    v = view(app, state)
    if v["status"] == "verified":
        return
    if v["status"] == "review" and role == "admin" and not any(p["status"] in ("failed", "pending", "not_started") for p in v["people"]):
        return
    waiting = [p["name"] for p in v["people"] if p["status"] != "verified"]
    if v["business"] and v["business"]["status"] != "verified":
        waiting.append("the business")
    raise ApiError(409, "identity_incomplete", "Identity checks aren't complete, so this application can't be approved yet.",
                   {"status": v["status"], "waiting": waiting})


# ── starting checks ────────────────────────────────────────────────────────────
async def start(app: Application, state: dict[str, Any], person_id: str, *, transport: httpx.AsyncBaseTransport | None = None) -> dict[str, Any]:
    person = next((p for p in people_for(app, state) if p["id"] == person_id), None)
    if person is None:
        raise ApiError(404, "person_not_found", "We couldn't find that person on the application.")
    record = load(app)
    current = record["people"].get(person_id) or {}
    if current.get("status") == "verified":
        raise ApiError(409, "already_verified", "This person is already verified.")
    s = get_settings()
    reference = f"{app.id}:{person_id}"
    if s.identity_provider == "simulated":
        out = {"id": current.get("verificationId") or new_id("oid"), "url": f"{s.portal_base_url.rstrip('/')}/identity/simulated", "status": "pending"}
    else:
        first, _, last = person["name"].partition(" ")
        out = await _origoid("/v1/verifications", {
            "reference": reference, "role": person["role"],
            "person": {"firstName": first, "lastName": last, "email": person.get("email"), "mobile": person.get("mobile")},
            "redirectUrl": f"{s.portal_base_url.rstrip('/')}/identity/done",
            # Everyone but the applicant (who opens the link on screen) gets it from OrigoID by SMS and email.
            "notify": person_id != "applicant",
        }, transport)
    record["people"][person_id] = {"status": "pending", "verificationId": out["id"], "url": out.get("url"), "checks": [],
                                   "name": person["name"], "role": person["role"], "updatedAt": _now()}
    if is_business(state) and not record.get("business"):
        record["business"] = await _business(app, state, transport)
    save(app, record)
    return record["people"][person_id]


async def _business(app: Application, state: dict[str, Any], transport: httpx.AsyncBaseTransport | None) -> dict[str, Any]:
    s = get_settings()
    if s.identity_provider == "simulated":
        return {"status": "pending", "checkId": new_id("kyb"), "checks": [], "updatedAt": _now()}
    out = await _origoid("/v1/business-checks", {"reference": app.id, "abn": state.get("abn"), "acn": state.get("acn"),
                                                 "name": state.get("businessName")}, transport)
    return {"status": RESULT_STATUS.get(str(out.get("status")), "pending"), "checkId": out["id"], "checks": out.get("checks") or [],
            "updatedAt": _now()}


async def _origoid(path: str, body: dict[str, Any], transport: httpx.AsyncBaseTransport | None) -> dict[str, Any]:
    s = get_settings()
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=transport) as c:
            r = await c.post(f"{s.origoid_api_url.rstrip('/')}{path}", json=body,
                             headers={"Authorization": f"Bearer {s.origoid_api_key}", "Idempotency-Key": str(body.get("reference"))})
    except httpx.HTTPError as e:
        raise ApiError(503, "identity_unavailable", "We can't start identity checks right now. Try again in a few minutes.") from e
    if r.status_code >= 400:
        raise ApiError(503, "identity_unavailable", "We can't start identity checks right now. Try again in a few minutes.")
    out = r.json()
    if not isinstance(out, dict) or not out.get("id"):
        raise ApiError(503, "identity_unavailable", "We can't start identity checks right now. Try again in a few minutes.")
    return out


# ── results ──────────────────────────────────────────────────────────────────
def verify_signature(header: str | None, body: bytes, secret: str, now: float | None = None) -> None:
    """OrigoID-Signature: t=<seconds>,v1=<hex>. Constant-time compare; old or future timestamps refused."""
    parts = dict(p.split("=", 1) for p in (header or "").split(",") if "=" in p)
    try:
        t = int(parts.get("t", ""))
    except ValueError:
        t = 0
    sigs = [v for k, v in (p.split("=", 1) for p in (header or "").split(",") if "=" in p) if k == "v1"]
    now = time.time() if now is None else now
    if not t or abs(now - t) > SIGNATURE_TOLERANCE_S or not sigs or not secret:
        raise ApiError(401, "invalid_signature", "The signature didn't match. Check the webhook secret and try again.")
    expected = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, s) for s in sigs):
        raise ApiError(401, "invalid_signature", "The signature didn't match. Check the webhook secret and try again.")


def apply_result(app: Application, kind: str, data: dict[str, Any]) -> str:
    """Record one result. Returns the new status. Unknown ids are refused (a result is never invented)."""
    record = load(app)
    status = RESULT_STATUS.get(str(data.get("status")))
    if status is None:
        raise ApiError(422, "invalid_result", "That result status isn't one we know. Use pass, refer or fail.")
    checks = [{"name": str(c.get("name"))[:40], "result": str(c.get("result"))[:16]} for c in data.get("checks") or [] if isinstance(c, dict)][:20]
    if kind == "business_check.completed":
        b = record.get("business") or {}
        if b.get("checkId") != data.get("id"):
            raise ApiError(404, "unknown_check", "We couldn't find that business check. Check the id and send it again.")
        b.update(status=status, checks=checks, updatedAt=_now())
        record["business"] = b
    else:
        person = next((p for p in record["people"].values() if p.get("verificationId") == data.get("id")), None)
        if person is None:
            raise ApiError(404, "unknown_verification", "We couldn't find that verification. Check the id and send it again.")
        person.update(status=status, checks=checks, url=None, updatedAt=_now())
    save(app, record)
    return status
