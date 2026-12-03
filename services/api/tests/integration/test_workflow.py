"""Aion workspace credit queue: stages, roles, assignment, internal notes, timeline."""

from datetime import UTC, datetime

import pytest
from sqlalchemy import update

from app.db.models import Application
from app.db.session import sessions

from .conftest import BROKER, STAFF, auth

pytestmark = pytest.mark.asyncio(loop_scope="session")


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal", "product": "personal"})
    assert r.status_code == 201, r.text
    return r.json()["applicationId"], r.json()["resumeToken"]


async def queued(api):
    """A submitted application in stage `new` (the full submit path is covered in test_journey_flow)."""
    app_id, token = await start(api)
    now = datetime.now(UTC)
    async with sessions()() as session, session.begin():
        await session.execute(
            update(Application)
            .where(Application.id == app_id)
            .values(status="submitted", submitted_at=now, stage="new", stage_changed_at=now)
        )
    return app_id, token


async def move(api, app_id, stage, headers=STAFF, reason=None):
    return await api.post(f"/v1/staff/applications/{app_id}/stage", headers=headers, json={"stage": stage, "reason": reason})


async def verify_identity(api, app_id, token, outcome="pass"):
    r = await api.post(f"/v1/applications/{app_id}/identity/applicant/start", headers=auth(token))
    assert r.status_code == 200, r.text
    r = await api.post(f"/v1/applications/{app_id}/identity/simulate", headers=auth(token), json={"personId": "applicant", "outcome": outcome})
    assert r.status_code == 200, r.text
    return r.json()


async def test_stage_transitions_and_roles(api):
    app_id, token = await queued(api)

    r = await move(api, app_id, "in_review", BROKER)
    assert r.status_code == 200, r.text
    assert r.json()["stage"] == "in_review" and r.json()["stageChangedAt"]
    assert r.json()["allowedStages"] == ["approved", "declined", "more_info", "withdrawn"]

    # brokers can't approve, decline or settle
    for stage in ("approved", "declined"):
        r = await move(api, app_id, stage, BROKER)
        assert r.status_code == 403 and r.json()["error"]["code"] == "forbidden"

    # identity checks must be complete first
    r = await move(api, app_id, "approved", STAFF, reason="Strong serviceability")
    assert r.status_code == 409 and r.json()["error"]["code"] == "identity_incomplete"
    await verify_identity(api, app_id, token)
    r = await move(api, app_id, "approved", STAFF, reason="Strong serviceability")
    assert r.status_code == 200 and r.json()["stage"] == "approved"

    # invalid transition → 409 with the allowed stages
    r = await move(api, app_id, "in_review")
    assert r.status_code == 409 and r.json()["error"]["code"] == "invalid_transition"
    assert r.json()["error"]["details"] == {"from": "approved", "to": "in_review", "allowed": ["settled", "withdrawn"]}

    assert (await move(api, app_id, "settled", BROKER)).status_code == 403
    r = await move(api, app_id, "settled")
    assert r.status_code == 200 and r.json()["stage"] == "settled" and r.json()["allowedStages"] == []

    # settled is final — not even withdrawn
    assert (await move(api, app_id, "withdrawn")).status_code == 409
    # unknown stage → 422
    assert (await move(api, app_id, "funded")).status_code == 422


async def test_more_info_loop_and_withdrawal(api):
    app_id, token = await queued(api)
    for stage in ("in_review", "more_info", "in_review", "more_info"):
        r = await move(api, app_id, stage, BROKER, reason="Need latest payslip" if stage == "more_info" else None)
        assert r.status_code == 200, f"{stage}: {r.text}"
    assert (await move(api, app_id, "approved")).status_code == 409, "approve only from in_review"
    r = await move(api, app_id, "withdrawn", BROKER, reason="Customer bought elsewhere")
    assert r.status_code == 200 and r.json()["stage"] == "withdrawn"
    status = (await api.get(f"/v1/applications/{app_id}", headers=auth(token))).json()
    assert status["status"] == "withdrawn", "withdrawal is customer-facing too"


async def test_decline_is_final_and_drafts_are_not_in_the_queue(api):
    app_id, _ = await queued(api)
    assert (await move(api, app_id, "declined")).status_code == 409, "decline only from in_review"
    await move(api, app_id, "in_review")
    r = await move(api, app_id, "declined", reason="Outside policy")
    assert r.status_code == 200
    assert (await move(api, app_id, "withdrawn")).status_code == 409

    draft_id, _ = await start(api)
    r = await move(api, draft_id, "in_review")
    assert r.status_code == 409 and r.json()["error"]["code"] == "not_submitted"
    assert (await move(api, "LUM_nope", "in_review")).status_code == 404
    assert (await api.post(f"/v1/staff/applications/{app_id}/stage", json={"stage": "in_review"})).status_code == 401


async def test_assign_and_queue_filters(api):
    app_id, _ = await queued(api)
    other_id, _ = await queued(api)

    r = await api.post(f"/v1/staff/applications/{app_id}/assign", headers=BROKER, json={"assignee": "Blake Broker"})
    assert r.status_code == 200
    assert r.json()["assignee"] == "Blake Broker" and r.json()["assignedAt"]
    assert (await api.post(f"/v1/staff/applications/{app_id}/assign", headers=STAFF, json={"assignee": ""})).status_code == 422

    r = await api.get("/v1/staff/applications", headers=BROKER, params={"assignee": "Blake Broker", "stage": "new"})
    assert r.status_code == 200
    ids = [a["applicationId"] for a in r.json()]
    assert app_id in ids and other_id not in ids
    row = next(a for a in r.json() if a["applicationId"] == app_id)
    assert row["stage"] == "new" and row["assignee"] == "Blake Broker" and row["submittedAt"]
    assert "aionStatus" not in row

    r = await api.get("/v1/staff/applications", headers=STAFF, params={"q": other_id})
    assert [a["applicationId"] for a in r.json()] == [other_id] and r.headers["x-total-count"] == "1"

    r = await api.get("/v1/staff/applications", headers=STAFF, params={"unassigned": True, "stage": "new", "limit": 200})
    ids = [a["applicationId"] for a in r.json()]
    assert other_id in ids and app_id not in ids

    # newest first, paginated
    page1 = (await api.get("/v1/staff/applications", headers=STAFF, params={"stage": "new", "limit": 1})).json()
    page2 = (await api.get("/v1/staff/applications", headers=STAFF, params={"stage": "new", "limit": 1, "offset": 1})).json()
    assert page1[0]["applicationId"] == other_id and page2[0]["applicationId"] == app_id

    r = await api.post(f"/v1/staff/applications/{app_id}/assign", headers=STAFF, json={"assignee": None})
    assert r.status_code == 200 and r.json()["assignee"] is None and r.json()["assignedAt"] is None
    detail = (await api.get(f"/v1/staff/applications/{app_id}", headers=STAFF)).json()
    assert detail["workflow"]["assignee"] is None and "aion" not in detail and "outbox" not in detail


async def test_notes_are_internal_only(api):
    app_id, token = await queued(api)
    secret = "Spoke to the employer — confirmed probation ends next month"
    r = await api.post(f"/v1/staff/applications/{app_id}/notes", headers=STAFF, json={"body": secret})
    assert r.status_code == 201
    assert r.json()["author"] == "Morgan Manager" and r.json()["body"] == secret and r.json()["id"]
    await api.post(f"/v1/staff/applications/{app_id}/notes", headers=BROKER, json={"body": "Second note"})
    assert (await api.post(f"/v1/staff/applications/{app_id}/notes", headers=STAFF, json={"body": ""})).status_code == 422

    notes = (await api.get(f"/v1/staff/applications/{app_id}/notes", headers=BROKER)).json()
    assert [n["body"] for n in notes] == ["Second note", secret], "newest first"
    assert notes[0]["author"] == "Blake Broker"

    # never on customer endpoints
    for path in (f"/v1/applications/{app_id}", f"/v1/applications/{app_id}/journey", f"/v1/applications/{app_id}/documents"):
        r = await api.get(path, headers=auth(token))
        assert r.status_code == 200 and "probation" not in r.text and "Second note" not in r.text, path
    assert (await api.get(f"/v1/staff/applications/{app_id}/notes")).status_code == 401
    assert (await api.get(f"/v1/staff/applications/{app_id}/notes", headers=auth(token))).status_code == 401


async def test_timeline_newest_first_and_masked(api):
    app_id, _ = await queued(api)
    await api.post(f"/v1/staff/applications/{app_id}/assign", headers=STAFF, json={"assignee": "Blake Broker"})
    await move(api, app_id, "in_review", BROKER)
    await move(api, app_id, "more_info", BROKER, reason="Need a bank statement")
    await api.post(f"/v1/staff/applications/{app_id}/notes", headers=BROKER, json={"body": "Emailed jane@example.com"})

    events = (await api.get(f"/v1/staff/applications/{app_id}/timeline", headers=BROKER)).json()
    actions = [e["action"] for e in events]
    assert actions[:5] == ["note.added", "stage.changed", "stage.changed", "application.assigned", "application.created"]
    assert [e["id"] for e in events] == sorted((e["id"] for e in events), reverse=True)
    more = events[1]
    assert more["actor"] == "staff:Blake Broker" and more["result"] == "more_info"
    assert more["detail"] == {"from": "in_review", "to": "more_info", "reason": "Need a bank statement"}
    assert events[3]["detail"] == {"from": None, "to": "Blake Broker"}
    assert "jane@example.com" not in str(events), "note bodies are not copied into the timeline"

    page = (
        await api.get(f"/v1/staff/applications/{app_id}/timeline", headers=BROKER, params={"limit": 2, "before": events[1]["id"]})
    ).json()
    assert [e["id"] for e in page] == [events[2]["id"], events[3]["id"]]
    assert (await api.get("/v1/staff/applications/LUM_nope/timeline", headers=STAFF)).status_code == 404


async def test_identity_referral_needs_an_admin_and_a_failure_blocks(api):
    app_id, token = await queued(api)
    await move(api, app_id, "in_review")
    view = await verify_identity(api, app_id, token, outcome="refer")
    assert view["status"] == "review" and view["people"][0]["status"] == "review"
    # the customer never sees a watchlist result, only checks that passed
    assert all(c["name"] != "watchlist" for c in view["people"][0]["checks"])
    r = await move(api, app_id, "approved", STAFF)
    assert r.status_code == 409 and r.json()["error"]["code"] == "identity_incomplete"
    staff_view = await api.get(f"/v1/staff/applications/{app_id}/identity", headers=STAFF)
    assert staff_view.status_code == 200 and staff_view.json()["record"]["people"]["applicant"]["status"] == "review"

    other, tok2 = await queued(api)
    await move(api, other, "in_review")
    await verify_identity(api, other, tok2, outcome="fail")
    assert (await move(api, other, "approved", STAFF)).status_code == 409
