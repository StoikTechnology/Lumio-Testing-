"""Lumio core API — FastAPI application (system of record; also serves the Aion staff workspace)."""

from __future__ import annotations

import hmac
import logging
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.api import health
from app.api.v1 import account, applications, bank, collateral, documents, estimate, identity, lookup, members, parties, reference, staff
from app.core import cache, errors
from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.session import dispose
from app.services import address_lookup

log = logging.getLogger("lumio.api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await address_lookup.start()
    try:
        yield
    finally:
        await address_lookup.stop()
        await cache.close()
        await dispose()


class OriginVerify:
    """Staging and production: only requests that came through CloudFront (and so through the WAF) are
    served. CloudFront adds X-Lumio-Origin with a secret the client never sees; anything without it is
    answered 403 before any route runs. Pure ASGI, so it costs nothing per request."""

    def __init__(self, app, secrets: list[str]):  # type: ignore[no-untyped-def]
        self.app, self.secrets = app, [s.encode() for s in secrets]

    async def __call__(self, scope, receive, send):  # type: ignore[no-untyped-def]
        if scope["type"] == "http" and self.secrets:
            sent = dict(scope.get("headers") or []).get(b"x-lumio-origin", b"")
            if not any(hmac.compare_digest(sent, s) for s in self.secrets):
                body = b'{"error":{"code":"forbidden","message":"Forbidden","details":null}}'
                await send({"type": "http.response.start", "status": 403,
                            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)


class RequestContext(BaseHTTPMiddleware):
    """Request id, timing log line and security headers on every response."""

    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        t0 = time.perf_counter()
        response = await call_next(request)
        ms = (time.perf_counter() - t0) * 1000
        response.headers["X-Request-Id"] = rid
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        response.headers["Cross-Origin-Resource-Policy"] = "same-site"
        if get_settings().is_deployed:
            response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
        # Never log query strings or bodies (tokens, personal data). Lookup paths hold a place id: log the template.
        path = request.url.path
        if path.startswith("/v1/lookup/"):
            path = getattr(request.scope.get("route"), "path", "/v1/lookup")
        log.info(
            "request",
            extra={"rid": rid, "method": request.method, "path": path, "status": response.status_code, "ms": round(ms, 1)},
        )
        return response


def create_app() -> FastAPI:
    s = get_settings()
    setup_logging(s.log_level)
    problems = s.deployment_problems()
    if problems:
        # Fail fast: a deployed API with development settings must not serve a single request.
        raise RuntimeError(f"Refusing to start in {s.environment}: " + "; ".join(problems))
    app = FastAPI(
        title="Lumio API",
        version="2.0.0",
        lifespan=lifespan,
        description="Lumio core API — customer journey intake, decision-of-record engines and the Aion (Anika workplace) staff workspace.",
        docs_url=None if s.is_production else "/docs",
        redoc_url=None,
        # operationId = the handler's name (unique across routers), e.g. save_journey — used by generated clients.
        generate_unique_id_function=lambda route: route.name,
    )
    errors.install(app)
    app.add_middleware(RequestContext)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Party-Token", "X-Portal-Session", "X-Request-Id"],
        expose_headers=["X-Request-Id", "Idempotent-Replay", "Retry-After", "X-Assessment-Cache", "X-Total-Count"],
    )
    secrets = [v.strip() for v in s.origin_verify_secrets.split(",") if v.strip()]
    if secrets:
        app.add_middleware(OriginVerify, secrets=secrets)
    for r in (health.router, applications.router, account.router, bank.router, collateral.router, identity.router, members.router, parties.router, documents.router,
              estimate.router, lookup.router, reference.router, staff.router):
        app.include_router(r)
    return app


app = create_app()
