"""
A small HTTP layer for the demo runtime: requests as plain values, a route table, multipart
form parsing, and the API's JSON / error envelope (app/core/errors.py).

Routes are registered with `@route(METHOD, "/v1/...")` using the API's own path templates; each
picks up its request schema and response model from contracts/api/openapi.json (app/demo/openapi.py).
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from email.parser import BytesParser
from email.policy import HTTP
from typing import Any
from urllib.parse import parse_qs, urlsplit

from app.core.errors import INVALID_REQUEST, ApiError, _body
from app.demo import openapi


@dataclass
class UploadedFile:
    filename: str | None
    content_type: str | None
    data: bytes


class InvalidRequest(Exception):
    """The body doesn't match the route's request schema (422 invalid_request)."""

    def __init__(self, details: list[dict[str, Any]]):
        super().__init__("invalid request")
        self.details = details


@dataclass
class Request:
    method: str
    path: str
    headers: dict[str, str]  # lower-case names
    raw: bytes
    query: dict[str, str] = field(default_factory=dict)
    params: dict[str, str] = field(default_factory=dict)
    data: Any = None  # the validated JSON body, or the form fields (files as UploadedFile)
    errors: list[dict[str, Any]] = field(default_factory=list)

    def header(self, name: str) -> str | None:
        return self.headers.get(name.lower())

    @property
    def body(self) -> Any:
        """The validated body. Schema errors surface here, after the handler's access checks: FastAPI
        runs a route's dependencies (authentication) before it reports body validation errors, while a
        body that isn't JSON at all is rejected first (parse_request)."""
        if self.errors:
            raise InvalidRequest(self.errors)
        return self.data


@dataclass
class Response:
    status: int
    body: Any = None  # JSON value; None with 204
    headers: dict[str, str] = field(default_factory=dict)
    shaped: bool = False  # True: pass the body through the route's response model (a handler that also sets headers)

    def encode(self) -> tuple[int, dict[str, str], bytes]:
        if self.status == 204:
            return 204, dict(self.headers), b""
        data = json.dumps(self.body, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
        return self.status, {"content-type": "application/json", **self.headers}, data


Handler = Callable[..., Any]


@dataclass
class Route:
    method: str
    template: str
    handler: Handler
    status: int
    exclude_unset: bool
    regex: re.Pattern[str]
    op: dict[str, Any] | None

    def respond(self, out: Any) -> Response:
        """A handler's return value as the response: a Response passes through as is (errors, replays,
        the API's JSONResponse replies) unless marked `shaped`; anything else is shaped by the route's
        response model, as FastAPI does."""
        if isinstance(out, Response):
            return Response(out.status, self.shape(out.body, out.status), out.headers) if out.shaped else out
        if self.status == 204:
            return Response(204)
        return Response(self.status, self.shape(out, self.status))

    def shape(self, body: Any, status: int) -> Any:
        return openapi.shape(body, openapi.response_schema(self.op, status), exclude_unset=self.exclude_unset)


ROUTES: list[Route] = []


def _regex(template: str) -> re.Pattern[str]:
    parts = re.split(r"(\{[a-z_]+\})", template)
    return re.compile("^" + "".join(f"(?P<{p[1:-1]}>[^/]+)" if p.startswith("{") else re.escape(p) for p in parts) + "$")


def route(method: str, template: str, *, status: int = 200, exclude_unset: bool = False) -> Callable[[Handler], Handler]:
    """Register a handler `fn(rt, req, **path_params)` for the API route `METHOD template`
    (status: the route's success status; exclude_unset: FastAPI's response_model_exclude_unset)."""

    def add(fn: Handler) -> Handler:
        ROUTES.append(Route(method, template, fn, status, exclude_unset, _regex(template), openapi.operation(method, template)))
        return fn

    return add


def match(method: str, path: str) -> tuple[Route | None, dict[str, str], bool]:
    """(route, path params, whether the path exists for another method)."""
    other = False
    for r in ROUTES:
        m = r.regex.match(path)
        if m:
            if r.method == method:
                return r, m.groupdict(), True
            other = True
    return None, {}, other


def error(e: ApiError) -> Response:
    return Response(e.status, _body(e.code, e.message, e.details), dict(e.headers or {}))


def invalid(details: list[dict[str, Any]]) -> Response:
    return Response(422, _body("invalid_request", INVALID_REQUEST, details))


def parse_form(content_type: str, raw: bytes) -> dict[str, Any]:
    """multipart/form-data → {name: str | UploadedFile}."""
    msg = BytesParser(policy=HTTP).parsebytes(f"Content-Type: {content_type}\r\n\r\n".encode() + raw)
    out: dict[str, Any] = {}
    if not msg.is_multipart():
        return out
    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        payload = part.get_payload(decode=True) or b""
        filename = part.get_filename()
        if filename is not None:
            out[str(name)] = UploadedFile(filename, part.get_content_type(), payload)
        else:
            out[str(name)] = payload.decode(part.get_content_charset() or "utf-8")
    return out


def parse_request(method: str, url: str, headers: dict[str, str], raw: bytes, rt: Route, params: dict[str, str]) -> Request | Response:
    """Build the request and check its body against the route's request schema: a body that isn't JSON
    is a 422 straight away; schema errors are kept for `Request.body` (422 after the access checks)."""
    parts = urlsplit(url)
    req = Request(
        method,
        parts.path,
        {k.lower(): v for k, v in headers.items()},
        raw,
        {k: v[-1] for k, v in parse_qs(parts.query).items()},
        params,
    )
    media, schema = openapi.request_schema(rt.op)
    ctype = req.header("content-type") or ""
    if media == "multipart/form-data" or ctype.startswith("multipart/form-data"):
        form = parse_form(ctype, raw) if ctype.startswith("multipart/") else {}
        # Files are checked by the handler; the text fields against the schema.
        texts = {k: v for k, v in form.items() if not isinstance(v, UploadedFile)}
        files = {k: v for k, v in form.items() if isinstance(v, UploadedFile)}
        props = (openapi._resolve(schema).get("properties") or {}) if schema else {}
        text_schema = None
        if schema:
            s = openapi._resolve(schema)
            file_fields = [k for k, p in props.items() if p.get("contentMediaType") or p.get("format") == "binary"]
            text_schema = {**s, "properties": {k: p for k, p in props.items() if k not in file_fields}, "required": [k for k in s.get("required") or [] if k not in file_fields]}
            missing = [{"loc": ["body", k], "msg": "Field required"} for k in file_fields if k in (s.get("required") or []) and k not in files]
        else:
            missing = []
        body, errs = openapi.validate(texts, text_schema, ["body"])
        req.data, req.errors = {**body, **files}, missing + errs
        return req
    if schema is None:
        req.data = json.loads(raw) if raw else None
        return req
    if not raw:
        if (rt.op or {}).get("requestBody", {}).get("required"):
            req.errors = [{"loc": ["body"], "msg": "Field required"}]
            return req
        req.data, req.errors = openapi.validate({}, schema, ["body"])
        return req
    try:
        data = json.loads(raw)
    except ValueError:
        return invalid([{"loc": ["body"], "msg": "JSON decode error"}])
    req.data, req.errors = openapi.validate(data, schema, ["body"])
    return req
