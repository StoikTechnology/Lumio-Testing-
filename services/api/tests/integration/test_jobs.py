"""Internal job queue: party notifications and deferred payslip extraction, run by the worker."""

import asyncio
from datetime import timedelta

import pytest

from app.core.security import open_sealed
from app.db.models import Job
from app.db.session import sessions
from app.services import jobs, llm_client, notify

from .conftest import BROKER, STAFF, auth

pytestmark = pytest.mark.asyncio(loop_scope="session")


async def start(api):
    r = await api.post("/v1/applications", json={"loanUse": "personal"})
    return r.json()["applicationId"], r.json()["resumeToken"]


async def app_jobs(api, app_id, **params):
    r = await api.get("/v1/staff/jobs", headers=STAFF, params={"applicationId": app_id, **params})
    assert r.status_code == 200, r.text
    return r.json()["items"]


@pytest.fixture
def sent(monkeypatch):
    """Capture party invites instead of logging them."""
    calls = []

    async def send(**kw):
        calls.append(kw)
        return "captured"

    monkeypatch.setattr(notify, "send_party_invite", send)
    return calls


async def invite(api, app_id, token, ref="joint"):
    r = await api.post(
        f"/v1/applications/{app_id}/parties",
        headers=auth(token),
        json={"partyRef": ref, "kind": "joint", "name": "Alex Brown", "email": "alex@example.com", "mobile": "0400333444"},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_party_invite_is_enqueued_then_sent_by_the_worker(api, sent):
    await api.drain()
    app_id, token = await start(api)
    out = await invite(api, app_id, token)
    assert out["devCode"] and out["devPartyToken"], "development still returns the code and link"
    assert sent == [], "nothing is sent inside the request"

    [job] = await app_jobs(api, app_id)
    assert job["kind"] == "notify" and job["status"] == "pending" and job["ref"] == "joint"
    assert "payload" not in job

    assert await api.drain() >= 1
    [call] = [c for c in sent if c["email"] == "alex@example.com"]
    assert call["code"] == out["devCode"] and call["link"].endswith(f"#party-{out['devPartyToken']}") and call["kind"] == "joint"

    [job] = await app_jobs(api, app_id)
    assert job["status"] == "done" and job["doneAt"] and job["attempts"] == 0
    async with sessions()() as session:
        row = await session.get(Job, job["id"])
        payload = open_sealed(row.payload_sealed, aad=app_id)
    assert payload == {"template": "party_invite", "sent": True}, "link token and code are not kept once sent"

    events = (await api.get(f"/v1/staff/applications/{app_id}/timeline", headers=STAFF)).json()
    assert {"party.invited", "party.invite_sent"} <= {e["action"] for e in events}


async def test_failed_notification_goes_dead_and_staff_can_retry(api, sent, monkeypatch):
    await api.drain()
    app_id, token = await start(api)
    await invite(api, app_id, token)

    async def no_provider(**kw):
        raise NotImplementedError("Configure an email/SMS provider")

    monkeypatch.setattr(notify, "send_party_invite", no_provider)
    await api.drain()
    [job] = await app_jobs(api, app_id)
    assert job["status"] == "dead" and job["attempts"] == 1 and "provider" in job["error"]
    dead = (await api.get("/v1/staff/jobs", headers=BROKER, params={"status": "dead"})).json()
    assert dead["counts"]["dead"] >= 1 and job["id"] in [j["id"] for j in dead["items"]]

    async def send(**kw):
        sent.append(kw)

    monkeypatch.setattr(notify, "send_party_invite", send)
    r = await api.post(f"/v1/staff/jobs/{job['id']}/retry", headers=BROKER)
    assert r.status_code == 200 and r.json()["status"] == "pending" and r.json()["attempts"] == 0
    await api.drain()
    [job] = await app_jobs(api, app_id)
    assert job["status"] == "done" and len(sent) == 1
    assert (await api.post(f"/v1/staff/jobs/{job['id']}/retry", headers=STAFF)).status_code == 409
    assert (await api.post("/v1/staff/jobs/job_nope/retry", headers=STAFF)).status_code == 404
    assert (await api.get("/v1/staff/jobs")).status_code == 401


async def test_extraction_retried_when_llm_unavailable(api, monkeypatch):
    await api.drain()
    app_id, token = await start(api)

    async def down(data, file_name, content_type, transport=None):
        raise llm_client.LlmUnavailable("connection refused")

    monkeypatch.setattr(llm_client, "extract_payslip", down)
    r = await api.post(
        f"/v1/applications/{app_id}/documents",
        headers=auth(token),
        data={"kind": "payslips"},
        files={"file": ("payslip.pdf", b"%PDF-1.4 test", "application/pdf")},
    )
    assert r.status_code == 201, r.text
    doc_id = r.json()["documentId"]
    assert r.json()["extraction"]["status"] == "pending"
    [job] = await app_jobs(api, app_id)
    assert job["kind"] == "extract_document" and job["ref"] == doc_id and job["status"] == "pending"

    # still down: the job backs off and stays pending
    await api.drain()
    [job] = await app_jobs(api, app_id)
    assert job["status"] == "pending" and job["attempts"] == 1 and "unavailable" in job["error"]

    # the service is back; make the job due now (as a staff retry would) and let the worker run it
    async def up(data, file_name, content_type, transport=None):
        assert data == b"%PDF-1.4 test"
        return {"status": "extracted", "fields": {"grossPay": 2500}, "confidence": 0.93, "warnings": [], "missing": [], "method": "test"}

    monkeypatch.setattr(llm_client, "extract_payslip", up)
    assert (await api.post(f"/v1/staff/jobs/{job['id']}/retry", headers=STAFF)).status_code == 200
    await api.drain()
    [job] = await app_jobs(api, app_id)
    assert job["status"] == "done"
    [doc] = (await api.get(f"/v1/applications/{app_id}/documents", headers=auth(token))).json()
    assert doc["extraction"]["status"] == "extracted" and doc["extraction"]["fields"] == {"grossPay": 2500}
    events = (await api.get(f"/v1/staff/applications/{app_id}/timeline", headers=STAFF)).json()
    assert any(e["action"] == "document.extracted" and e["ref"] == doc_id and e["result"] == "extracted" for e in events)


async def test_extraction_runs_inline_when_llm_is_up(api, fake_llm):
    app_id, token = await start(api)
    r = await api.post(
        f"/v1/applications/{app_id}/documents",
        headers=auth(token),
        data={"kind": "payslips"},
        files={"file": ("payslip.pdf", b"%PDF-1.4 test", "application/pdf")},
    )
    assert r.json()["extraction"]["status"] == "extracted"
    assert await app_jobs(api, app_id) == [], "no job when extraction succeeds at upload"


async def test_workers_never_run_the_same_job_twice(api, sent):
    await api.drain()
    app_id, token = await start(api)
    for i in range(6):
        await invite(api, app_id, token, ref=f"d{i}")
    await asyncio.gather(*(jobs.drain_once(sessions()) for _ in range(3)))
    refs = sorted(c["link"] for c in sent)
    assert len(refs) == 6 and len(set(refs)) == 6
    assert all(j["status"] == "done" for j in await app_jobs(api, app_id))


async def test_backoff_is_capped():
    assert [jobs.backoff(n).total_seconds() for n in (1, 2, 3, 4)] == [1, 4, 16, 64]
    assert jobs.backoff(20) == timedelta(minutes=15)
