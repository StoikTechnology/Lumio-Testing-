"""Deployed-environment guards: fail-fast settings, origin verification, the client address, staff OIDC,
real file types, SMS numbers."""

from __future__ import annotations

import time

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI, Request

from app.core import staff_oidc
from app.core.config import Settings
from app.core.errors import ApiError
from app.main import OriginVerify
from app.services import document_rules, notify

GOOD = dict(
    environment="production",
    data_keys="k1:" + "ab" * 32,
    lookup_key="cd" * 32,
    database_url="postgresql+asyncpg://lumio@db.cluster-x.ap-southeast-2.rds.amazonaws.com:5432/lumio?ssl=require",
    redis_url="rediss://:pw@cache.serverless.apse2.cache.amazonaws.com:6379/0",
    cors_origins=["https://apply.lumio.finance"],
    origin_verify_secrets="x" * 40,
    client_ip_header="cloudfront-viewer-address",
    storage_backend="s3",
    s3_bucket="lumio-production-documents",
    staff_oidc_issuer="https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_abc",
    staff_oidc_audience="client123",
    llm_service_token="t" * 48,
    portal_base_url="https://apply.lumio.finance/portal",
    bank_return_url="https://apply.lumio.finance/bank",
    notify_provider="aws",
    ses_from_address="hello@lumio.finance",
    abr_guid="guid",
    bureau_provider="equifax",
    bank_provider="openbanking",
    identity_provider="origoid",
    origoid_api_url="https://api.origoid.com",
    origoid_api_key="key",
    origoid_webhook_secret="w" * 40,
    collateral_provider="live",
)


def settings(**over):
    values = {**GOOD, **over}
    return Settings.model_validate(values)


def test_good_production_settings_pass():
    assert settings().deployment_problems() == []


@pytest.mark.parametrize(
    ("over", "problem"),
    [
        ({"data_keys": ""}, "DATA_KEYS is empty"),
        ({"data_keys": "k1:" + "11" * 32}, "DATA_KEYS has a key"),
        ({"database_url": "postgresql+asyncpg://lumio@db/lumio"}, "require TLS"),
        ({"redis_url": "redis://cache:6379/0"}, "REDIS_URL must use TLS"),
        ({"cors_origins": ["http://localhost:5173"]}, "CORS_ORIGINS"),
        ({"origin_verify_secrets": "short"}, "ORIGIN_VERIFY_SECRETS"),
        ({"client_ip_header": "peer"}, "CLIENT_IP_HEADER"),
        ({"storage_backend": "local"}, "STORAGE_BACKEND"),
        ({"staff_oidc_issuer": ""}, "OIDC"),
        ({"llm_service_token": "dev-llm-token"}, "LLM_SERVICE_TOKEN"),
        ({"notify_provider": "log"}, "NOTIFY_PROVIDER=aws"),
        ({"identity_provider": "simulated"}, "IDENTITY_PROVIDER can't be simulated"),
        ({"collateral_provider": "simulated"}, "COLLATERAL_PROVIDER can't be simulated"),
        ({"bureau_provider": "simulated"}, "BUREAU_PROVIDER can't be simulated"),
        ({"origoid_webhook_secret": "short"}, "OrigoID needs"),
    ],
)
def test_bad_production_settings_are_refused(over, problem):
    assert any(problem in p for p in settings(**over).deployment_problems())


def test_development_has_no_deployment_checks():
    assert settings(environment="development", data_keys="", redis_url="redis://x").deployment_problems() == []


def test_staging_allows_simulated_providers_but_not_insecure_transport():
    st = settings(environment="staging", identity_provider="simulated", bureau_provider="simulated", notify_provider="log")
    assert st.deployment_problems() == []
    assert settings(environment="staging", redis_url="redis://x").deployment_problems()


# ── origin verification ─────────────────────────────────────────────────────
def _app(secret: str) -> FastAPI:
    app = FastAPI()

    @app.get("/ping")
    async def ping() -> dict[str, str]:
        return {"ok": "yes"}

    app.add_middleware(OriginVerify, secrets=[secret, "old-" + secret])
    return app


async def test_requests_without_the_origin_secret_are_refused():
    app = _app("s" * 40)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        assert (await c.get("/ping")).status_code == 403
        assert (await c.get("/ping", headers={"X-Lumio-Origin": "wrong"})).status_code == 403
        assert (await c.get("/ping", headers={"X-Lumio-Origin": "s" * 40})).status_code == 200
        # rotation: the previous secret still works until it's removed
        assert (await c.get("/ping", headers={"X-Lumio-Origin": "old-" + "s" * 40})).status_code == 200


# ── client address ───────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    ("header", "value", "expect"),
    [
        ("peer", "203.0.113.7:4312", "1.2.3.4"),
        ("cloudfront-viewer-address", "203.0.113.7:4312", "203.0.113.7"),
        ("cloudfront-viewer-address", "2001:db8::1:443", "2001:db8::1"),
        ("cloudfront-viewer-address", "", "1.2.3.4"),
        ("x-lumio-client-ip", "2001:db8::1", "2001:db8::1"),
    ],
)
def test_client_ip(monkeypatch, header, value, expect):
    from app.api import deps

    monkeypatch.setattr(deps, "get_settings", lambda: Settings(client_ip_header=header))
    scope = {"type": "http", "headers": [(header.encode(), value.encode()), (b"x-forwarded-for", b"6.6.6.6")],
             "client": ("1.2.3.4", 5000)}
    assert deps.client_ip(Request(scope)) == expect


# ── staff OIDC ───────────────────────────────────────────────────────────────
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ISS = "https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_test"


def token(**claims):
    now = int(time.time())
    body = {"iss": ISS, "aud": "client123", "sub": "u1", "iat": now, "exp": now + 600, "token_use": "id",
            "cognito:groups": ["lumio-manager"], "name": "Priya Shah", **claims}
    return jwt.encode(body, KEY, algorithm="RS256")


def check(tok):
    return staff_oidc.decode(tok, key=KEY.public_key(), issuer=ISS, audience="client123")


def test_oidc_valid_token():
    claims = check(token())
    assert staff_oidc.role_for(claims["cognito:groups"], "broker:lumio-broker,manager:lumio-manager,admin:lumio-admin") == "manager"


@pytest.mark.parametrize("bad", [{"aud": "other"}, {"iss": "https://evil"}, {"exp": 1}, {"token_use": "access"}])
def test_oidc_refuses_bad_tokens(bad):
    with pytest.raises(jwt.PyJWTError):
        check(token(**bad))


def test_oidc_refuses_another_key_and_hs256():
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    forged = jwt.encode({"iss": ISS, "aud": "client123", "sub": "u", "iat": 1, "exp": int(time.time()) + 60}, other, algorithm="RS256")
    with pytest.raises(jwt.PyJWTError):
        check(forged)
    with pytest.raises(jwt.PyJWTError):
        check(jwt.encode({"iss": ISS, "aud": "client123", "sub": "u"}, "secret", algorithm="HS256"))


def test_highest_role_wins_and_no_group_is_none():
    mapping = "broker:lumio-broker,manager:lumio-manager,admin:lumio-admin"
    assert staff_oidc.role_for(["lumio-broker", "lumio-admin"], mapping) == "admin"
    assert staff_oidc.role_for(["everyone"], mapping) is None
    assert staff_oidc.role_for(None, mapping) is None


# ── real file types ──────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    ("data", "ctype"),
    [(b"%PDF-1.7\n", "application/pdf"), (b"\xff\xd8\xff\xe0JFIF", "image/jpeg"), (b"\x89PNG\r\n\x1a\nxx", "image/png"),
     (b"\x00\x00\x00\x18ftypheic", "image/heic"), (b"Gross pay 1,000", "text/plain")],
)
def test_real_files_are_accepted(data, ctype):
    document_rules.check_content(data, ctype)


@pytest.mark.parametrize(
    ("data", "ctype"),
    [(b"MZ\x90\x00", "application/pdf"), (b"<script>", "image/png"), (b"%PDF-1.7", "image/jpeg"), (b"\x00\x01binary", "text/plain")],
)
def test_disguised_files_are_refused(data, ctype):
    with pytest.raises(ApiError) as e:
        document_rules.check_content(data, ctype)
    assert e.value.status == 415


# ── SMS numbers ──────────────────────────────────────────────────────────────
@pytest.mark.parametrize("raw", ["0412 345 678", "+61412345678", "412345678", "(04) 1234 5678"])
def test_mobile_numbers_to_e164(raw):
    assert notify.e164(raw) == "+61412345678"


@pytest.mark.parametrize("raw", ["0712345678", "+1 555 0100", "12345"])
def test_non_mobiles_are_refused(raw):
    with pytest.raises(notify.NotifyUnavailable):
        notify.e164(raw)


def test_unknown_key_ids_refetch_at_most_every_five_minutes(monkeypatch):
    fetches = []

    class Client:
        def get_signing_keys(self, refresh=False):
            fetches.append(refresh)
            return [jwt.PyJWK.from_dict({**jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key(), as_dict=True), "kid": "k1", "alg": "RS256"})]

    monkeypatch.setattr(staff_oidc, "_jwks", lambda issuer: Client())
    monkeypatch.setattr(staff_oidc, "_last_refresh", {})
    good = jwt.encode({"sub": "u"}, KEY, algorithm="RS256", headers={"kid": "k1"})
    forged = jwt.encode({"sub": "u"}, KEY, algorithm="RS256", headers={"kid": "made-up"})
    assert staff_oidc.signing_key(ISS, good).key_id == "k1"
    for _ in range(3):
        with pytest.raises(jwt.InvalidTokenError):
            staff_oidc.signing_key(ISS, forged)
    assert fetches.count(True) == 1  # one forced refetch, not one per forged token


@pytest.mark.parametrize(("cidrs", "ip", "ok"), [
    ("", "8.8.8.8", True),
    ("203.0.113.0/24", "203.0.113.9", True),
    ("203.0.113.0/24,2001:db8::/32", "2001:db8::5", True),
    ("203.0.113.0/24", "198.51.100.1", False),
    ("203.0.113.0/24", "not-an-ip", False),
])
def test_staff_network_allowlist(monkeypatch, cidrs, ip, ok):
    from app.api import deps

    monkeypatch.setattr(deps, "get_settings", lambda: Settings(client_ip_header="x-lumio-client-ip", staff_allowed_cidrs=cidrs))
    scope = {"type": "http", "headers": [(b"x-lumio-client-ip", ip.encode())], "client": ("10.0.0.1", 5000)}
    assert deps._staff_network_ok(Request(scope)) is ok


async def test_large_payslips_go_to_a_person_not_the_llm():
    from app.services import llm_client

    def refuse(request):  # the LLM must not be called
        raise AssertionError("called the LLM")

    import httpx

    out = await llm_client.extract_payslip(b"x" * (llm_client.MAX_EXTRACT_BYTES + 1), "big.pdf", "application/pdf",
                                           transport=httpx.MockTransport(refuse))
    assert out["status"] == "needs_review" and out["method"] == "too_large"
