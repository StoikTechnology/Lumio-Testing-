"""app/api/v1/bank.py: Connect your bank, with the simulated provider (BANK_PROVIDER=simulated): no
bank is contacted and no data is shared, and the response says so (provider.simulated)."""

from __future__ import annotations

from typing import Any

from app.demo.http import Request, route
from app.demo.runtime import Runtime, iso_z
from app.demo.store import Application, utcnow
from app.services import bank_rules

INSTITUTIONS = bank_rules.SIMULATED_INSTITUTIONS


def _view(app: Application) -> dict[str, Any]:
    record = app.bank
    if record is None and app.bank_connected:  # verified by the credit team (staff route)
        record = {"status": "connected"}
    return bank_rules.view(bank_rules.SIMULATED, record, [dict(i) for i in INSTITUTIONS])


@route("GET", "/v1/applications/{app_id}/bank")
def bank_connection(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    return _view(rt.applicant_app(req, app_id))


@route("POST", "/v1/applications/{app_id}/bank/connect")
def connect_bank(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    b = req.body
    bank_rules.check_can_connect(app.status)
    chosen = bank_rules.check_connect(b["institutions"], b["months"], b["consent"], INSTITUTIONS)
    result = bank_rules.simulated_result(chosen)
    now = iso_z(utcnow())
    app.bank = {
        "provider": "simulated",
        "ref": bank_rules.new_ref("simulated"),
        "status": "connected",
        "institutions": chosen,
        "months": b["months"],
        "startedAt": now,
        "connectedAt": now,
        "redirectUrl": None,
    }
    app.bank_connected, app.bank_conduct = True, result["conduct"]
    rt.audit(app.id, "applicant", "bank.consented", result="simulated", detail={"institutions": len(chosen), "months": b["months"]})
    rt.audit(app.id, "api", "bank.connected", result="simulated")
    return _view(app)


@route("DELETE", "/v1/applications/{app_id}/bank")
def disconnect_bank(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
    app = rt.applicant_app(req, app_id)
    bank_rules.check_can_connect(app.status)
    app.bank, app.bank_connected, app.bank_conduct = None, False, None
    rt.audit(app.id, "applicant", "bank.disconnected", result="simulated")
    return _view(app)
