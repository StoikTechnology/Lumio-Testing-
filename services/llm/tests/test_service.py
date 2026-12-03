"""Pipeline, HTTP and cache tests, plus the optional OpenAI / Azure OpenAI provider.
Claude (the default provider) is covered in test_anthropic.py."""

import base64
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient

from app import cache
from app.anika.explain import explain
from app.config import Settings
from app.extract.payslip import AI_FALLBACK, extract
from app.extract.schema import PAYSLIP_SCHEMA, normalise_fields
from app.extract.text import pdf_text
from app.main import app, provider
from app.providers import make_provider
from app.providers.openai_provider import OpenAIProvider

SAMPLES = Path(__file__).resolve().parents[3] / "apps/web/public/samples"
AUTH = {"Authorization": "Bearer svc-test"}
ALL_NULL = {k: None for k in PAYSLIP_SCHEMA["properties"]} | {"isPayslip": True, "confidence": 0.9, "uncertainFields": [], "warnings": []}


@pytest.fixture(autouse=True)
def no_cache(monkeypatch):
    async def miss(key):
        return None

    async def noop(*a, **k):
        return None

    monkeypatch.setattr(cache, "get_json", miss)
    monkeypatch.setattr(cache, "set_json", noop)


def completion(body: dict, content: str | None, finish: str = "stop", refusal: str | None = None) -> httpx2.Response:
    return httpx2.Response(
        200,
        json={
            "id": "chatcmpl-1",
            "object": "chat.completion",
            "created": 1_790_000_000,
            "model": body["model"],
            "choices": [{"index": 0, "finish_reason": finish, "message": {"role": "assistant", "content": content, "refusal": refusal}}],
            "usage": {"prompt_tokens": 1200, "completion_tokens": 180, "total_tokens": 1380},
        },
    )


def settings(kind: str = "openai", **kw: Any) -> Settings:
    base: dict[str, Any] = {
        "llm_provider": kind,
        "llm_max_retries": 0,
        "llm_model": "gpt-test",
        "llm_explain_model": "gpt-test-mini",
        "llm_max_tokens": 1500,
    }
    if kind == "openai":
        base |= {"openai_api_key": "sk-test"}
    elif kind == "azure":
        base |= {
            "azure_openai_endpoint": "https://lumio-aue.openai.azure.com/",
            "azure_openai_api_key": "az-test",
            "azure_openai_api_version": "2024-10-21",
            "llm_model": "payslip-deploy",
            "llm_explain_model": "explain-deploy",
        }
    return Settings(**(base | kw))


def fake(
    fields: dict | None = None,
    seen: list | None = None,
    *,
    kind: str = "openai",
    handler: Callable[[httpx2.Request], httpx2.Response] | None = None,
    **kw: Any,
) -> OpenAIProvider:
    """A real OpenAIProvider whose HTTP calls hit a mock transport (never the network)."""
    fields = fields or {}
    log = seen if seen is not None else []

    def default(request: httpx2.Request) -> httpx2.Response:
        body = json.loads(request.content)
        log.append({"url": str(request.url), "headers": dict(request.headers), "body": body})
        if body.get("response_format"):
            return completion(body, json.dumps(fields))
        return completion(body, fields.get("_text", ""))

    def wrapped(request: httpx2.Request) -> httpx2.Response:
        if handler is None:
            return default(request)
        log.append({"url": str(request.url), "headers": dict(request.headers), "body": json.loads(request.content)})
        return handler(request)

    return OpenAIProvider(settings(kind, **kw), http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(wrapped)))


def sample(n: int = 1) -> bytes:
    return (SAMPLES / f"payslip-sample-{n}.pdf").read_bytes()


# -- rules / provider=none ------------------------------------------------------------------


def test_sample_pdf_text_layer_and_rules():
    assert "Gross" in pdf_text(sample())


@pytest.mark.asyncio
async def test_rules_only_when_no_llm():
    r = await extract(sample(), "payslip-sample-1.pdf", "application/pdf", None)
    assert r["method"] == "text-parser" and r["status"] == "extracted"
    assert r["fields"]["grossThisPeriod"] > 0 and r["fields"]["payDate"]


def test_provider_none_or_missing_credentials_makes_no_provider():
    assert make_provider(Settings(llm_provider="none", openai_api_key="sk-x")) is None
    assert make_provider(Settings(llm_provider="openai", openai_api_key="")) is None
    assert (
        make_provider(Settings(llm_provider="azure", azure_openai_endpoint="https://x.openai.azure.com/", azure_openai_api_key="")) is None
    )
    assert isinstance(make_provider(settings("openai")), OpenAIProvider)
    assert make_provider(settings("azure")).name == "azure"  # type: ignore[union-attr]


# -- extraction -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_text_pdf_structured_extraction_is_cross_checked():
    data = sample()
    rules = await extract(data, "x.pdf", "application/pdf", None)
    seen: list = []
    llm_fields = {
        **ALL_NULL,
        **rules["fields"],
        "grossThisPeriod": rules["fields"]["grossThisPeriod"] + 500,
        "confidence": 0.97,
    }
    r = await extract(data, "x.pdf", "application/pdf", fake(llm_fields, seen))
    assert r["method"] == "llm+rules" and r["crossCheck"]["disagreements"] == ["grossThisPeriod"]
    assert any("pay before tax" in w for w in r["warnings"]) and r["fieldConfidence"]["grossThisPeriod"] == 0.5
    assert r["model"] == "gpt-test"
    req = seen[0]
    assert req["url"] == "https://api.openai.com/v1/chat/completions"
    assert req["headers"]["authorization"] == "Bearer sk-test"
    body = req["body"]
    fmt = body["response_format"]
    assert fmt["type"] == "json_schema" and fmt["json_schema"]["strict"] is True
    schema = fmt["json_schema"]["schema"]
    assert schema["additionalProperties"] is False and set(schema["required"]) == set(schema["properties"])
    assert "temperature" not in body and body["max_completion_tokens"] == 1500 and body["store"] is False
    assert body["messages"][0]["role"] == "system" and "payslip" in body["messages"][0]["content"]
    part = body["messages"][1]["content"][0]
    assert part["type"] == "text" and "<payslip_text>" in part["text"] and "Gross" in part["text"]


@pytest.mark.asyncio
async def test_image_is_sent_as_data_url_and_output_validated():
    seen: list = []
    png = b"\x89PNG fake"
    r = await extract(
        png,
        "scan.png",
        "image/png",
        fake(
            {
                **ALL_NULL,
                "employer": "ACME",
                "grossThisPeriod": "3485.00",
                "payDate": "17/09/2026",
                "frequency": "fortnightly",
                "netThisPeriod": -5,
                "abn": "12 345 678 901",
                "secret": "ignore me",
            },
            seen,
        ),
    )
    assert r["fields"]["grossThisPeriod"] == 3485 and r["fields"]["abn"] == "12345678901"
    assert "payDate" not in r["fields"] and "secret" not in r["fields"] and "netThisPeriod" not in r["fields"]
    part = seen[0]["body"]["messages"][1]["content"][0]
    assert part["type"] == "image_url"
    assert part["image_url"]["url"] == "data:image/png;base64," + base64.standard_b64encode(png).decode()


@pytest.mark.asyncio
async def test_scanned_pdf_sent_as_file_part_or_falls_back_when_disabled():
    scan = b"%PDF-1.4 no text layer"
    seen: list = []
    r = await extract(scan, "scan.pdf", "application/pdf", fake({**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000}, seen))
    part = seen[0]["body"]["messages"][1]["content"][0]
    assert part["type"] == "file" and part["file"]["file_data"].startswith("data:application/pdf;base64,")
    assert r["method"] == "llm" and r["fields"]["employer"] == "ACME"

    seen2: list = []
    r2 = await extract(scan, "scan.pdf", "application/pdf", fake({}, seen2, llm_pdf_file_input=False))
    assert seen2 == [] and r2["status"] == "needs_review" and r2["method"] == "none"


def test_strict_nulls_are_normalised_to_sparse_fields():
    out = normalise_fields({**ALL_NULL, "employer": "ACME", "warnings": None, "confidence": 1.7, "bogus": 1})
    assert out == {"isPayslip": True, "employer": "ACME", "confidence": 1.0, "uncertainFields": [], "warnings": []}


@pytest.mark.asyncio
async def test_not_a_payslip():
    r = await extract(b"%PDF-1.4", "menu.pdf", "application/pdf", fake({**ALL_NULL, "isPayslip": False}))
    assert r["status"] == "needs_review" and "doesn't look like a payslip" in r["warnings"][0]


def _status(code: int) -> Callable[[httpx2.Request], httpx2.Response]:
    return lambda req: httpx2.Response(code, json={"error": {"message": "nope", "type": "x"}}, headers={"x-request-id": "req_1"})


def _timeout(req: httpx2.Request) -> httpx2.Response:
    raise httpx2.ReadTimeout("timed out", request=req)


def _connect(req: httpx2.Request) -> httpx2.Response:
    raise httpx2.ConnectError("refused", request=req)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "handler",
    [
        _status(429),
        _status(500),
        _status(503),
        _status(400),
        _timeout,
        _connect,
        lambda req: completion(json.loads(req.content), None, refusal="I can't help with that."),
        lambda req: completion(json.loads(req.content), "", finish="content_filter"),
        lambda req: completion(json.loads(req.content), '{"employer": "ACM', finish="length"),
        lambda req: completion(json.loads(req.content), "not json"),
        lambda req: completion(json.loads(req.content), "[1, 2]"),
    ],
    ids=["429", "500", "503", "400", "timeout", "connect", "refusal", "content-filter", "length", "bad-json", "not-object"],
)
async def test_provider_failures_fall_back_to_rules(handler, monkeypatch, caplog):
    stored: list = []

    async def record(key, value, ttl):
        stored.append((key, ttl))

    monkeypatch.setattr(cache, "set_json", record)
    r = await extract(sample(), "p.pdf", "application/pdf", fake(handler=handler))
    assert r["method"] == "text-parser" and r["status"] == "extracted"
    assert any(w == AI_FALLBACK for w in r["warnings"])
    # A transient failure is cached only briefly, under the fallback key, so the model is retried later.
    ((key, ttl),) = stored
    assert ":fallback:" in key and ttl == 600
    assert "Gross" not in caplog.text  # no document content in logs


# -- Azure ----------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_azure_client_uses_endpoint_deployment_and_api_version():
    seen: list = []
    p = fake({**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000}, seen, kind="azure")
    assert p.name == "azure" and p.model == "payslip-deploy"
    r = await extract(b"\x89PNG", "p.png", "image/png", p)
    assert r["fields"]["employer"] == "ACME"
    req = seen[0]
    assert req["url"] == "https://lumio-aue.openai.azure.com/openai/deployments/payslip-deploy/chat/completions?api-version=2024-10-21"
    assert req["headers"]["api-key"] == "az-test" and "authorization" not in req["headers"]
    assert "store" not in req["body"] and req["body"]["response_format"]["json_schema"]["strict"] is True

    await p.explain("sys", "{}", 100)
    assert "/deployments/explain-deploy/chat/completions" in seen[1]["url"]


# -- explanations ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_explain_happy_path_and_guardrails():
    facts = {"lenders": [{"name": "Wisr", "rate": 11.9, "comparisonRate": 12.6, "weeklyRepayment": 136}]}
    t = await explain("matches", facts, None)
    assert t["method"] == "template" and "not an offer" in t["text"] and "comparison rate" in t["text"]

    seen: list = []
    ok = await explain("matches", facts, fake({"_text": "Wisr looks like a good fit at about 11.9% p.a."}, seen))
    assert ok["method"] == "llm" and ok["model"] == "gpt-test-mini" and "not an offer" in ok["text"]
    body = seen[0]["body"]
    assert body["model"] == "gpt-test-mini" and body["max_completion_tokens"] == 400 and "response_format" not in body
    assert body["messages"][0]["role"] == "system" and "Never promise approval" in body["messages"][0]["content"]
    assert "<FACTS>" in body["messages"][1]["content"] and "Wisr" in body["messages"][1]["content"]

    risky = await explain("matches", facts, fake({"_text": "Great news — you're approved for Wisr!"}))
    assert risky["method"] == "template" and risky["screened"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize("handler", [_status(429), _timeout, lambda req: completion(json.loads(req.content), "", finish="content_filter")])
async def test_explain_failures_use_template(handler):
    facts = {"weeklyRepayment": 120, "termMonths": 60}
    r = await explain("repayment", facts, fake(handler=handler))
    assert r["method"] == "template" and "not an offer" in r["text"]


# -- cache ----------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cache_hit_avoids_second_call_and_key_has_provider_and_model(monkeypatch):
    store: dict = {}

    async def get(key):
        return store.get(key)

    async def put(key, value, ttl):
        store[key] = value

    monkeypatch.setattr(cache, "get_json", get)
    monkeypatch.setattr(cache, "set_json", put)
    seen: list = []
    p = fake({**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000}, seen)
    first = await extract(b"\x89PNG one", "a.png", "image/png", p)
    second = await extract(b"\x89PNG one", "a.png", "image/png", p)
    assert len(seen) == 1 and "cached" not in first and second["cached"] is True
    (key,) = store
    assert ":openai:gpt-test:" in key

    azure_seen: list = []
    await extract(b"\x89PNG one", "a.png", "image/png", fake({**ALL_NULL}, azure_seen, kind="azure"))
    assert len(azure_seen) == 1 and any(":azure:payslip-deploy:" in k for k in store)


# -- HTTP -----------------------------------------------------------------------------------


def test_http_auth_and_upload():
    app.dependency_overrides[provider] = lambda: None
    c = TestClient(app)
    assert c.post("/v1/extract/payslip").status_code == 401
    r = c.post("/v1/extract/payslip", headers=AUTH, files={"file": ("p2.pdf", sample(2), "application/pdf")})
    assert r.status_code == 200 and r.json()["status"] == "extracted"
    assert c.post("/v1/extract/payslip", headers=AUTH, files={"file": ("x.exe", b"MZ", "application/x-msdownload")}).status_code == 415
    app.dependency_overrides.clear()


def test_healthz_reports_provider_and_models_never_keys(monkeypatch):
    import app.main as main

    async def pong():
        return True

    monkeypatch.setattr(cache, "ping", pong)
    s = settings("azure", azure_openai_api_key="az-super-secret")
    monkeypatch.setattr(main, "get_settings", lambda: s)
    body = TestClient(app).get("/healthz").json()
    assert body["llm"] == "azure" and body["model"] == "payslip-deploy" and body["explainModel"] == "explain-deploy"
    assert body["azureApiVersion"] == "2024-10-21" and body["llmConfigured"] is True
    assert "az-super-secret" not in json.dumps(body) and "lumio-aue" not in json.dumps(body)

    monkeypatch.setattr(main, "get_settings", lambda: Settings(llm_provider="openai", openai_api_key=""))
    body = TestClient(app).get("/healthz").json()
    assert body["llm"] == "disabled" and body["model"] is None and body["llmConfigured"] is False
