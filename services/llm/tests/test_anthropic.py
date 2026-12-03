"""Claude (Anthropic API) provider — the default. All HTTP goes to an httpx2.MockTransport (no network, no key)."""

import asyncio
import base64
import json
import logging
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import cache
from app.anika.explain import explain
from app.config import Settings
from app.extract.payslip import AI_FALLBACK, extract
from app.extract.schema import PAYSLIP_SCHEMA, schema_errors
from app.main import app
from app.providers import make_provider
from app.providers.anthropic_provider import AnthropicProvider

SAMPLES = Path(__file__).resolve().parents[3] / "apps/web/public/samples"
ALL_NULL = {k: None for k in PAYSLIP_SCHEMA["properties"]} | {"isPayslip": True, "confidence": 0.9, "uncertainFields": [], "warnings": []}
MESSAGES_URL = "https://api.anthropic.com/v1/messages"


STRICT_OK = {"service_token": "s" * 40, "redis_url": "rediss://cache:6379/0"}  # what staging and production require


@pytest.fixture(autouse=True)
def no_cache(monkeypatch):
    stored: list = []

    async def miss(key):
        return None

    async def record(key, value, ttl):
        stored.append((key, ttl))

    monkeypatch.setattr(cache, "get_json", miss)
    monkeypatch.setattr(cache, "set_json", record)
    return stored


def message(body: dict, text: str, stop: str = "end_turn", *, thinking: bool = False, cache_read: int = 0) -> httpx2.Response:
    content: list[dict[str, Any]] = [{"type": "thinking", "thinking": "Reading the payslip…", "signature": "sig"}] if thinking else []
    content.append({"type": "text", "text": text})
    return httpx2.Response(
        200,
        headers={"request-id": "req_test123"},
        json={
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "model": body["model"],
            "content": content,
            "stop_reason": stop,
            "stop_sequence": None,
            "usage": {"input_tokens": 1500, "output_tokens": 220, "cache_creation_input_tokens": 0, "cache_read_input_tokens": cache_read},
        },
    )


def settings(**kw: Any) -> Settings:
    base: dict[str, Any] = {"llm_provider": "anthropic", "anthropic_api_key": "sk-ant-test", "llm_max_retries": 0}
    return Settings(**(base | kw))


def fake(
    fields: dict | None = None,
    seen: list | None = None,
    *,
    text: str | None = None,
    handler: Callable[[httpx2.Request], httpx2.Response] | None = None,
    **kw: Any,
) -> AnthropicProvider:
    """A real AnthropicProvider whose HTTP calls hit a mock transport."""
    log = seen if seen is not None else []

    def wrapped(request: httpx2.Request) -> httpx2.Response:
        body = json.loads(request.content)
        log.append({"url": str(request.url), "headers": dict(request.headers), "body": body})
        if handler is not None:
            return handler(request)
        if "output_config" in body:
            return message(body, json.dumps(fields or {}))
        return message(body, text or "")

    return AnthropicProvider(settings(**kw), http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(wrapped)))


def sample(n: int = 1) -> bytes:
    return (SAMPLES / f"payslip-sample-{n}.pdf").read_bytes()


def _error(code: int, kind: str) -> Callable[[httpx2.Request], httpx2.Response]:
    return lambda req: httpx2.Response(
        code,
        headers={"request-id": "req_err1"},
        json={"type": "error", "error": {"type": kind, "message": "nope"}, "request_id": "req_err1"},
    )


def _timeout(req: httpx2.Request) -> httpx2.Response:
    raise httpx2.ReadTimeout("timed out", request=req)


def _connect(req: httpx2.Request) -> httpx2.Response:
    raise httpx2.ConnectError("refused", request=req)


# -- configuration --------------------------------------------------------------------------


def test_defaults_lead_with_claude():
    s = Settings(environment="test")
    assert s.llm_provider == "anthropic"
    assert s.llm_model == "claude-sonnet-5-5" and s.llm_explain_model == "claude-haiku-5-5"
    assert s.llm_max_tokens >= 4096 and s.llm_prompt_cache is True
    assert Settings(llm_provider="anthropic", llm_model="claude-opus-5-5").llm_model == "claude-opus-5-5"
    assert Settings(llm_provider="openai").llm_model == "gpt-4.1"  # the optional alternative keeps its own defaults


@pytest.mark.parametrize("env", ["production", "staging"])
def test_missing_key_fails_fast_in_production(env):
    with pytest.raises(ValidationError, match="ANTHROPIC_API_KEY"):
        Settings(environment=env, **STRICT_OK, llm_provider="anthropic", anthropic_api_key="")
    with pytest.raises(ValidationError, match="OPENAI_API_KEY"):
        Settings(environment=env, **STRICT_OK, llm_provider="openai", openai_api_key="")
    # Explicitly offline is allowed anywhere; a configured key starts normally.
    assert Settings(environment=env, **STRICT_OK, llm_provider="none").llm_enabled is False
    assert Settings(environment=env, **STRICT_OK, llm_provider="anthropic", anthropic_api_key="sk-ant-x").llm_enabled is True


@pytest.mark.parametrize("env", ["development", "test"])
def test_missing_key_falls_back_to_none_with_warning_in_dev(env, caplog):
    with caplog.at_level(logging.WARNING, logger="anika.config"):
        s = Settings(environment=env, **STRICT_OK, llm_provider="anthropic", anthropic_api_key="")
    assert s.llm_enabled is False and make_provider(s) is None
    assert "ANTHROPIC_API_KEY is not set" in caplog.text


def test_factory_builds_claude_provider_with_client_options():
    p = make_provider(settings(anthropic_base_url="https://llm-gw.internal.example/anthropic", llm_timeout_s=12, llm_max_retries=3))
    assert isinstance(p, AnthropicProvider) and p.name == "anthropic"
    assert str(p.client.base_url).startswith("https://llm-gw.internal.example/anthropic")
    assert p.client.max_retries == 3 and p.client.timeout == 12
    assert make_provider(Settings(llm_provider="none", anthropic_api_key="sk-ant-x")) is None


# -- extraction -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_pdf_sent_as_document_block_with_structured_output_and_cross_check(no_cache):
    data = sample()
    rules = await extract(data, "x.pdf", "application/pdf", None)
    assert rules["llmStatus"] == "off"
    seen: list = []
    llm_fields = {**ALL_NULL, **rules["fields"], "grossThisPeriod": rules["fields"]["grossThisPeriod"] + 500, "confidence": 0.97}
    r = await extract(data, "x.pdf", "application/pdf", fake(llm_fields, seen))

    assert r["llmStatus"] == "ok" and "llmError" not in r
    assert r["method"] == "llm+rules" and r["crossCheck"]["disagreements"] == ["grossThisPeriod"]
    assert r["fieldConfidence"]["grossThisPeriod"] == 0.5 and any("pay before tax" in w for w in r["warnings"])
    assert r["model"] == "claude-sonnet-5-5" and r["status"] == "extracted"
    assert any(":anthropic:claude-sonnet-5-5:" in k and ":fallback:" not in k and ttl == 30 * 24 * 3600 for k, ttl in no_cache)

    (req,) = seen
    assert req["url"] == MESSAGES_URL
    assert req["headers"]["x-api-key"] == "sk-ant-test" and req["headers"]["anthropic-version"]
    body = req["body"]
    assert body["model"] == "claude-sonnet-5-5" and body["max_tokens"] == 4096
    assert not {"temperature", "top_p", "top_k", "thinking", "tools"} & set(body)
    assert body["output_config"] == {"format": {"type": "json_schema", "schema": PAYSLIP_SCHEMA}}
    (system,) = body["system"]
    assert system["cache_control"] == {"type": "ephemeral"} and "payslip" in system["text"]
    doc, instruction = body["messages"][0]["content"]
    assert doc == {
        "type": "document",
        "source": {"type": "base64", "media_type": "application/pdf", "data": base64.standard_b64encode(data).decode()},
    }
    assert instruction == {"type": "text", "text": "Record this payslip."}


@pytest.mark.asyncio
@pytest.mark.parametrize("media_type", ["image/png", "image/jpeg", "image/webp"])
async def test_image_sent_as_image_block_and_thinking_blocks_ignored(media_type):
    img = b"\x89PNG fake image bytes"
    fields = {**ALL_NULL, "employer": "ACME Pty Ltd", "grossThisPeriod": 3485, "frequency": "fortnightly", "payDate": "2026-09-17"}
    seen: list = []

    def handler(req: httpx2.Request) -> httpx2.Response:
        return message(json.loads(req.content), json.dumps(fields), thinking=True)

    r = await extract(img, "scan", media_type, fake(seen=seen, handler=handler))
    assert r["llmStatus"] == "ok" and r["method"] == "llm" and r["status"] == "extracted"
    assert r["fields"] == {"employer": "ACME Pty Ltd", "grossThisPeriod": 3485, "frequency": "fortnightly", "payDate": "2026-09-17"}
    block = seen[0]["body"]["messages"][0]["content"][0]
    assert block == {
        "type": "image",
        "source": {"type": "base64", "media_type": media_type, "data": base64.standard_b64encode(img).decode()},
    }


@pytest.mark.asyncio
async def test_scanned_pdf_goes_to_claude_as_document():
    seen: list = []
    r = await extract(
        b"%PDF-1.4 no text layer", "scan.pdf", "application/pdf", fake({**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000}, seen)
    )
    assert seen[0]["body"]["messages"][0]["content"][0]["type"] == "document"
    assert r["method"] == "llm" and r["fields"]["employer"] == "ACME"


@pytest.mark.asyncio
async def test_plain_text_sent_as_text_block():
    seen: list = []
    await extract(b"Gross pay 3,000.00", "p.txt", "text/plain", fake({**ALL_NULL}, seen))
    block = seen[0]["body"]["messages"][0]["content"][0]
    assert block["type"] == "text" and "<payslip_text>" in block["text"] and "Gross pay" in block["text"]


@pytest.mark.asyncio
async def test_not_a_payslip_from_claude():
    r = await extract(b"%PDF-1.4", "menu.pdf", "application/pdf", fake({**ALL_NULL, "isPayslip": False}))
    assert r["status"] == "needs_review" and r["llmStatus"] == "ok" and "doesn't look like a payslip" in r["warnings"][0]


def test_schema_errors_reports_field_names_only():
    assert schema_errors({**ALL_NULL}) == []
    assert schema_errors([1]) == ["<root>"]
    assert schema_errors({**ALL_NULL, "grossThisPeriod": "3485"}) == ["grossThisPeriod"]
    assert schema_errors({**ALL_NULL, "isPayslip": 1}) == ["isPayslip"]
    assert schema_errors({**ALL_NULL, "confidence": True}) == ["confidence"]
    assert schema_errors({**ALL_NULL, "frequency": "yearly"}) == ["frequency"]
    assert schema_errors({**ALL_NULL, "warnings": [1]}) == ["warnings"]
    assert sorted(schema_errors({k: v for k, v in ALL_NULL.items() if k != "employer"} | {"extra": 1})) == ["employer", "extra"]


def _reply(text: str, stop: str = "end_turn") -> Callable[[httpx2.Request], httpx2.Response]:
    return lambda req: message(json.loads(req.content), text, stop)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("handler", "reason"),
    [
        (_reply("not json"), "invalid_output"),
        (_reply("[1, 2]"), "invalid_output"),
        (_reply(json.dumps({"employer": "ACME"})), "invalid_output"),  # missing required keys
        (_reply(json.dumps({**ALL_NULL, "grossThisPeriod": "lots"})), "invalid_output"),  # wrong type
        (_reply(json.dumps({**ALL_NULL, "secret": 1})), "invalid_output"),  # additional property
        (_reply(json.dumps({**ALL_NULL, "employmentBasis": "gig"})), "invalid_output"),  # not in enum
        (_reply('{"employer": "ACM', "max_tokens"), "truncated"),
        (_reply("I can't help with that.", "refusal"), "refusal"),
        (_reply("", "pause_turn"), "invalid_output"),
        (_error(429, "rate_limit_error"), "rate_limited"),
        (_error(529, "overloaded_error"), "overloaded"),
        (_error(500, "api_error"), "server_error"),
        (_error(504, "timeout_error"), "timeout"),
        (_error(400, "invalid_request_error"), "rejected"),
        (_error(401, "authentication_error"), "auth"),
        (_error(413, "request_too_large"), "too_large"),
        (_timeout, "timeout"),
        (_connect, "connection"),
    ],
    ids=[
        "not-json",
        "not-object",
        "missing-keys",
        "wrong-type",
        "extra-key",
        "bad-enum",
        "max-tokens",
        "refusal",
        "pause-turn",
        "429",
        "529",
        "500",
        "504",
        "400",
        "401",
        "413",
        "timeout",
        "connect",
    ],
)
async def test_failures_fall_back_to_rules_and_are_cached_only_briefly(handler, reason, no_cache):
    r = await extract(sample(), "p.pdf", "application/pdf", fake(handler=handler))
    assert r["method"] == "text-parser" and r["status"] == "extracted"
    assert r["llmStatus"] == "fallback" and r["llmError"] == reason
    assert any(w == AI_FALLBACK for w in r["warnings"])
    # A transient failure is cached only under the fallback key, with the short TTL.
    ((key, ttl),) = no_cache
    assert ":fallback:" in key and ttl == 600


@pytest.mark.asyncio
async def test_image_failure_without_text_layer_needs_review():
    r = await extract(b"\x89PNG", "p.png", "image/png", fake(handler=_error(529, "overloaded_error")))
    assert r["status"] == "needs_review" and r["method"] == "none" and r["llmError"] == "overloaded"


@pytest.mark.asyncio
async def test_oversized_image_is_not_sent():
    seen: list = []
    r = await extract(b"\xff" * (8 * 1024 * 1024), "big.jpg", "image/jpeg", fake(seen=seen))
    assert seen == [] and r["llmStatus"] == "fallback" and r["llmError"] == "too_large"


@pytest.mark.asyncio
async def test_sdk_retries_overloaded_then_succeeds():
    calls: list = []

    def handler(req: httpx2.Request) -> httpx2.Response:
        calls.append(1)
        if len(calls) == 1:
            return httpx2.Response(
                529, headers={"retry-after-ms": "1"}, json={"type": "error", "error": {"type": "overloaded_error", "message": "x"}}
            )
        return message(json.loads(req.content), json.dumps({**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000}))

    r = await extract(b"\x89PNG", "p.png", "image/png", fake(handler=handler, llm_max_retries=1))
    assert len(calls) == 2 and r["llmStatus"] == "ok" and r["fields"]["employer"] == "ACME"


@pytest.mark.asyncio
async def test_unexpected_provider_exception_still_falls_back():
    class Broken:
        name, model, explain_model = "anthropic", "claude-sonnet-5-5", "claude-haiku-5-5"

        async def extract_payslip(self, *a):
            raise RuntimeError("bug")

        async def explain(self, *a, **k):
            raise RuntimeError("bug")

    r = await extract(sample(), "p.pdf", "application/pdf", Broken())
    assert r["method"] == "text-parser" and r["llmStatus"] == "fallback" and r["llmError"] == "error"
    e = await explain("repayment", {"weeklyRepayment": 120, "termMonths": 60}, Broken())
    assert e["method"] == "template"


# -- explanations ---------------------------------------------------------------------------

FACTS = {"lenders": [{"name": "Wisr", "rate": 11.9, "comparisonRate": 12.6, "weeklyRepayment": 136}]}


@pytest.mark.asyncio
async def test_explain_uses_haiku_with_guarded_cached_system_prompt():
    seen: list = []
    ok = await explain("matches", FACTS, fake(seen=seen, text="Wisr looks like a good fit at about 11.9% p.a."))
    assert ok["method"] == "llm" and ok["model"] == "claude-haiku-5-5" and "not an offer" in ok["text"]
    body = seen[0]["body"]
    assert body["model"] == "claude-haiku-5-5" and body["max_tokens"] == 400 and "output_config" not in body
    (system,) = body["system"]
    assert "Never promise approval" in system["text"] and system["cache_control"] == {"type": "ephemeral"}
    assert "<FACTS>" in body["messages"][0]["content"] and "Wisr" in body["messages"][0]["content"]


@pytest.mark.asyncio
async def test_explain_guard_rejection_uses_template():
    risky = await explain("matches", FACTS, fake(text="Great news — you're approved for Wisr, guaranteed!"))
    assert risky["method"] == "template" and risky["screened"] is True and "not an offer" in risky["text"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "handler",
    [_error(429, "rate_limit_error"), _error(529, "overloaded_error"), _timeout, _reply("", "refusal"), _reply("Wisr is", "max_tokens")],
    ids=["429", "529", "timeout", "refusal", "truncated"],
)
async def test_explain_failures_use_template(handler):
    r = await explain("repayment", {"weeklyRepayment": 120, "termMonths": 60}, fake(handler=handler))
    assert r["method"] == "template" and "not an offer" in r["text"]


def test_prompt_cache_can_be_disabled():
    p = fake(llm_prompt_cache=False)
    assert p._system("x") == [{"type": "text", "text": "x"}]


# -- privacy --------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_logs_carry_usage_and_ids_but_no_personal_data(caplog):
    caplog.set_level(logging.DEBUG)
    data = sample()
    rules = await extract(data, "x.pdf", "application/pdf", None)
    name, employer = rules["fields"].get("employeeName", "Jordan Example"), rules["fields"].get("employer", "ACME")
    fields = {**ALL_NULL, "employeeName": name, "employer": employer, "grossThisPeriod": 4321.55, "abn": "51824753556"}

    def ok(req: httpx2.Request) -> httpx2.Response:
        body = json.loads(req.content)
        return message(body, json.dumps(fields) if "output_config" in body else "Wisr looks like a fit.", cache_read=900)

    await extract(data, "x.pdf", "application/pdf", fake(handler=ok))
    await extract(data, "x.pdf", "application/pdf", fake(handler=_reply(json.dumps({**fields, "grossThisPeriod": "x"}))))
    await extract(data, "x.pdf", "application/pdf", fake(handler=_error(400, "invalid_request_error")))
    await explain("matches", {**FACTS, "customerName": "Priya Fakename"}, fake(handler=ok))

    logged = caplog.text
    assert "anthropic extract ok" in logged and "anthropic explain ok" in logged
    assert "request_id=req_test123" in logged and "cache_read=900" in logged and "in=1500" in logged and f"bytes={len(data)}" in logged
    assert "status=400 request_id=req_err1" in logged and "fields=grossThisPeriod" in logged
    prompt_line = "document-reading assistant"
    for secret in [
        name,
        employer,
        "4321.55",
        "51824753556",
        "Priya Fakename",
        "Wisr",
        prompt_line,
        base64.standard_b64encode(data).decode()[:40],
        "Gross",
    ]:
        assert secret not in logged, secret
    assert all(r.name != "anthropic" or r.levelno >= logging.WARNING for r in caplog.records)


# -- HTTP -----------------------------------------------------------------------------------


def test_healthz_reports_claude_models_never_key(monkeypatch):
    import app.main as main

    async def pong():
        return True

    monkeypatch.setattr(cache, "ping", pong)
    monkeypatch.setattr(main, "get_settings", lambda: settings(anthropic_api_key="sk-ant-super-secret"))
    body = TestClient(app).get("/healthz").json()
    assert body["llm"] == "anthropic" and body["llmConfigured"] is True
    assert body["model"] == "claude-sonnet-5-5" and body["explainModel"] == "claude-haiku-5-5"
    assert "sk-ant-super-secret" not in json.dumps(body)


# -- SDK debug logging (ANTHROPIC_LOG) ------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("sdk_setup_after_lockdown", [False, True], ids=["sdk-import-first", "sdk-resets-levels-later"])
async def test_anthropic_log_debug_never_logs_payload_or_fields(monkeypatch, caplog, sdk_setup_after_lockdown):
    from anthropic._utils._logs import setup_logging as sdk_setup_logging

    from app.logsafety import lock_down_sdk_logging

    monkeypatch.setenv("ANTHROPIC_LOG", "debug")
    caplog.set_level(logging.DEBUG)  # root logger at DEBUG: only our filters stand between the SDK and the log
    data = sample() + b"\n%% LUMIO-PAYLOAD-MARKER-7f3a9c %%\n"  # a recognisable PDF payload
    fields = {**ALL_NULL, "employer": "Zebrafish Holdings Pty Ltd", "employeeName": "Quentin Placeholder", "grossThisPeriod": 7777.31}

    def ok(req: httpx2.Request) -> httpx2.Response:
        return message(json.loads(req.content), json.dumps(fields))

    try:
        if not sdk_setup_after_lockdown:
            sdk_setup_logging()  # what `import anthropic` does with ANTHROPIC_LOG=debug
        p = make_provider(settings())  # imports the provider module, then locks the SDK loggers down
        assert isinstance(p, AnthropicProvider)
        if sdk_setup_after_lockdown:
            sdk_setup_logging()  # levels go back to DEBUG; the filters must still drop the records
            assert logging.getLogger("anthropic").isEnabledFor(logging.DEBUG)
        p.client = p.client.copy(http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(ok)))
        r = await extract(data, "x.pdf", "application/pdf", p)
    finally:
        lock_down_sdk_logging()  # restore WARNING levels for later tests

    assert r["llmStatus"] == "ok" and r["fields"]["employer"] == "Zebrafish Holdings Pty Ltd"
    b64 = base64.standard_b64encode(data).decode()
    secrets = [b64[:40], b64[len(b64) // 2 : len(b64) // 2 + 40], b64[-40:], "LUMIO-PAYLOAD-MARKER", "Zebrafish", "Quentin", "7777.31"]
    secrets.append(base64.standard_b64encode(b"LUMIO-PAYLOAD-MARKER").decode()[:16])
    assert "anthropic extract ok" in caplog.text  # our own (safe) log line still gets through
    for rec in caplog.records:
        line = rec.getMessage()
        assert "Request options" not in line, rec.name
        for secret in secrets:
            assert secret not in line, (rec.name, secret)
        assert not (rec.name.startswith(("anthropic", "httpx", "httpcore")) and rec.levelno < logging.WARNING), rec.name


@pytest.mark.parametrize("var", ["ANTHROPIC_LOG", "OPENAI_LOG"])
def test_sdk_log_env_refused_in_production_and_warned_in_dev(monkeypatch, caplog, var):
    monkeypatch.setenv(var, "debug")
    for env in ("production", "staging"):
        with pytest.raises(ValidationError, match=var):
            Settings(environment=env, **STRICT_OK, llm_provider="anthropic", anthropic_api_key="sk-ant-x")
    with caplog.at_level(logging.WARNING, logger="anika.config"):
        assert Settings(environment="development", llm_provider="anthropic", anthropic_api_key="sk-ant-x").llm_enabled
    assert f"{var}=debug" in caplog.text
    monkeypatch.setenv(var, "warning")  # harmless levels are allowed
    Settings(environment="production", **STRICT_OK, llm_provider="anthropic", anthropic_api_key="sk-ant-x")


# -- time budget ----------------------------------------------------------------------------


def test_time_budget_defaults_fit_inside_the_core_api_timeouts():
    s = Settings(environment="production", **STRICT_OK, llm_provider="anthropic", anthropic_api_key="sk-ant-x")
    assert (s.llm_timeout_s, s.llm_explain_timeout_s, s.llm_max_retries) == (25, 8, 1)
    assert (s.llm_extract_deadline_s, s.llm_explain_deadline_s, s.llm_fallback_cache_ttl_s) == (50, 20, 600)
    assert s.llm_timeout_s * (s.llm_max_retries + 1) <= s.llm_extract_deadline_s < 60
    assert s.llm_explain_timeout_s * (s.llm_max_retries + 1) <= s.llm_explain_deadline_s < 30
    p = make_provider(s)
    assert isinstance(p, AnthropicProvider) and p.client.timeout == 25 and p.client.max_retries == 1 and p.explain_timeout == 8


@pytest.mark.parametrize(
    ("kw", "match"),
    [
        ({"llm_timeout_s": 30}, "LLM_TIMEOUT_S=30 x 2 attempts"),
        ({"llm_max_retries": 2}, "LLM_TIMEOUT_S=25 x 3 attempts"),
        ({"llm_explain_timeout_s": 15}, "LLM_EXPLAIN_TIMEOUT_S=15 x 2 attempts"),
        ({"llm_extract_deadline_s": 60}, "LLM_EXTRACT_DEADLINE_S=60 must be below"),
        ({"llm_explain_deadline_s": 30, "llm_explain_timeout_s": 8}, "LLM_EXPLAIN_DEADLINE_S=30 must be below"),
        ({"llm_timeout_s": 0}, "must be positive"),
    ],
)
def test_time_budget_validated_at_startup(kw, match, caplog):
    with pytest.raises(ValidationError, match=match):
        Settings(environment="production", **STRICT_OK, llm_provider="anthropic", anthropic_api_key="sk-ant-x", **kw)
    with caplog.at_level(logging.WARNING, logger="anika.config"):
        Settings(environment="development", llm_provider="anthropic", anthropic_api_key="sk-ant-x", **kw)
    assert match in caplog.text


async def _slow(req: httpx2.Request) -> httpx2.Response:
    await asyncio.sleep(5)
    return message(json.loads(req.content), "{}")


@pytest.mark.asyncio
async def test_extract_deadline_returns_rules_fallback(monkeypatch, no_cache):
    import app.extract.payslip as payslip

    monkeypatch.setattr(payslip, "get_settings", lambda: settings(llm_extract_deadline_s=0.2))
    started = time.perf_counter()
    r = await extract(sample(), "p.pdf", "application/pdf", fake(handler=_slow))
    assert time.perf_counter() - started < 2  # cancelled at the deadline, not left running
    assert r["method"] == "text-parser" and r["status"] == "extracted"
    assert r["llmStatus"] == "fallback" and r["llmError"] == "timeout"
    ((key, ttl),) = no_cache
    assert ":fallback:" in key and ttl == 600


@pytest.mark.asyncio
async def test_explain_deadline_returns_template(monkeypatch):
    import app.anika.explain as explain_mod

    monkeypatch.setattr(explain_mod, "get_settings", lambda: settings(llm_explain_deadline_s=0.2))
    started = time.perf_counter()
    r = await explain("repayment", {"weeklyRepayment": 120, "termMonths": 60}, fake(handler=_slow))
    assert time.perf_counter() - started < 2
    assert r["method"] == "template" and "not an offer" in r["text"]


@pytest.mark.asyncio
async def test_explain_uses_its_own_per_attempt_timeout():
    timeouts: list = []

    def handler(req: httpx2.Request) -> httpx2.Response:
        timeouts.append(req.extensions["timeout"]["read"])
        body = json.loads(req.content)
        return message(body, json.dumps({**ALL_NULL, "employer": "ACME"}) if "output_config" in body else "About $120 a week, an estimate.")

    p = fake(handler=handler, llm_timeout_s=25, llm_explain_timeout_s=8)
    await explain("repayment", {"weeklyRepayment": 120, "termMonths": 60}, p)
    await extract(b"\x89PNG", "p.png", "image/png", p)
    assert timeouts == [8, 25]


@pytest.mark.asyncio
async def test_fallback_cache_hit_avoids_a_second_model_call(monkeypatch):
    store: dict = {}

    async def get(key):
        return store.get(key)

    async def put(key, value, ttl):
        store[key] = (value, ttl)

    monkeypatch.setattr(cache, "get_json", lambda key: get(key) if key not in store else _value(store[key]))
    monkeypatch.setattr(cache, "set_json", put)
    calls: list = []
    p = fake(seen=calls, handler=_error(529, "overloaded_error"))
    first = await extract(sample(), "p.pdf", "application/pdf", p)
    second = await extract(sample(), "p.pdf", "application/pdf", p)  # e.g. the core API's retry job
    assert len(calls) == 1
    assert first["llmStatus"] == second["llmStatus"] == "fallback" and second["cached"] is True and "cached" not in first
    ((key, (_, ttl)),) = store.items()
    assert ":anthropic:claude-sonnet-5-5:fallback:" in key and ttl == 600
    # Once the fallback entry expires the model is tried again, and a success is cached under the normal key.
    store.clear()
    ok = fake(seen=calls, fields={**ALL_NULL, "employer": "ACME", "grossThisPeriod": 3000})
    third = await extract(sample(), "p.pdf", "application/pdf", ok)
    assert len(calls) == 2 and third["llmStatus"] == "ok"
    ((key, (_, ttl)),) = store.items()
    assert ":fallback:" not in key and ttl == 30 * 24 * 3600


async def _value(entry: tuple) -> Any:
    return entry[0]


@pytest.mark.asyncio
async def test_max_tokens_stop_is_reported_as_truncated(caplog):
    caplog.set_level(logging.WARNING)
    r = await extract(sample(), "p.pdf", "application/pdf", fake(handler=_reply('{"employer": "AC', "max_tokens")))
    assert r["llmStatus"] == "fallback" and r["llmError"] == "truncated"
    assert "anthropic extract truncated" in caplog.text and "stop=max_tokens max_tokens=4096" in caplog.text


@pytest.mark.parametrize("env", ["staging", "production"])
def test_deployed_service_refuses_dev_token_and_plain_redis(env):
    with pytest.raises(ValueError, match="SERVICE_TOKEN"):
        Settings(environment=env, llm_provider="none", service_token="dev-llm-token", redis_url="rediss://x:6379/0")
    with pytest.raises(ValueError, match="REDIS_URL"):
        Settings(environment=env, llm_provider="none", service_token="s" * 40, redis_url="redis://x:6379/0")


def test_service_token_in_its_own_header():
    from fastapi.testclient import TestClient

    from app.main import app

    c = TestClient(app)
    assert c.post("/v1/anika/explain", json={"topic": "x", "facts": {}}).status_code == 401
    ok = c.post("/v1/anika/explain", json={"topic": "x", "facts": {}}, headers={"X-Lumio-Service-Token": "svc-test"})
    assert ok.status_code != 401
