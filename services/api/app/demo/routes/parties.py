"""app/api/v1/parties.py: invites (main applicant) and the private portal (director / joint applicant)."""

from __future__ import annotations

from typing import Any

from app.demo.http import Request, route
from app.demo.runtime import Runtime
from app.services import party_rules


@route("POST", "/v1/applications/{app_id}/parties", status=201, exclude_unset=True)
def invite(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    """Nothing is sent in the demo: the link token and code come back, as in development."""
    app = rt.applicant_app(req, app_id)
    b = req.body
    party, token, code = rt.invite(app, ref=b["partyRef"], kind=b["kind"], name=b.get("name"), email=b.get("email"), mobile=b.get("mobile"))
    out: dict[str, Any] = {"partyRef": party.ref, "status": party.status, "expiresAt": party.token_expires_at.isoformat()}
    if not rt.production:
        out.update(devPartyToken=token, devCode=code)
    return out


@route("GET", "/v1/portal/preview")
def portal_preview(rt: Runtime, req: Request) -> dict[str, Any]:
    app, party = rt.party_link(req)
    return party_rules.preview(party.kind, party.contact, app.state, party.status, party.otp_attempts)


@route("POST", "/v1/portal/code", status=202, exclude_unset=True)
def portal_new_code(rt: Runtime, req: Request) -> dict[str, Any]:
    """Nothing is sent in the demo: the new code comes back, as in development."""
    app, party = rt.party_link(req)
    code = party_rules.new_code_for(party, req.header("x-party-token") or "")
    rt.audit(app.id, f"party:{party.ref}", "party.code_resent", party.ref, party.kind)
    out = party_rules.code_sent(party.contact, party.otp_attempts)
    if not rt.production:
        out["devCode"] = code
    return out


@route("POST", "/v1/portal/verify")
def portal_verify(rt: Runtime, req: Request) -> dict[str, Any]:
    _, party = rt.party_link(req)
    party_rules.check_code(party, req.header("x-party-token") or "", req.body["code"])
    return {"sessionToken": party_rules.open_session(party), "expiresInHours": party_rules.SESSION_HOURS}


@route("GET", "/v1/portal")
def portal(rt: Runtime, req: Request) -> dict[str, Any]:
    app, party = rt.party(req)
    return party_rules.context(
        app_id=app.id, party=party, contact=party.contact, app_state=app.state, loan_use=app.loan_use, product=app.product, state=party.state
    )


@route("PUT", "/v1/portal/journey")
def portal_journey(rt: Runtime, req: Request) -> Any:
    app, party = rt.party(req)
    scope, key = f"{app.id}:{party.ref}", req.header("idempotency-key")
    if (r := rt.replay(scope, key)) is not None:
        return r
    b = req.body
    return rt.remember(scope, key, 200, rt.save_party_journey(app, party, b["screen"], b["state"], rt.now(), b.get("stateVersion")))
