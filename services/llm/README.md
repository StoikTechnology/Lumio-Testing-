# Anika LLM service (`services/llm`)

Internal FastAPI service called only by the core API (`services/api`) with a bearer service token.

| Endpoint | Purpose |
|---|---|
| `POST /v1/extract/payslip` | multipart file (PDF / PNG / JPEG / WebP / GIF / text) → structured payslip fields, cross-checked with the rules parser |
| `POST /v1/anika/explain` | topic + customer-safe facts → short, guard-railed explanation |
| `GET /healthz` | liveness + provider / model names and prompt version — never keys or endpoints |

## Model provider: Claude (Anthropic API)

Anika runs on **Claude** through the Anthropic Messages API (official `anthropic` Python SDK, `AsyncAnthropic`).

```bash
LLM_PROVIDER=anthropic          # default
ANTHROPIC_API_KEY=sk-ant-...
LLM_MODEL=claude-sonnet-5-5                    # payslip extraction (default)
LLM_EXPLAIN_MODEL=claude-haiku-5-5    # explanations (default)
```

For offline development and CI, set `LLM_PROVIDER=none`: the rules parser and templates handle everything and
no external calls are made.

| Setting | Meaning |
|---|---|
| `LLM_PROVIDER` | `anthropic` (default) \| `none` (rules + templates, no external calls) \| `openai` / `azure` (optional alternative) |
| `ANTHROPIC_API_KEY` | Anthropic API key (required for `anthropic`) |
| `ANTHROPIC_BASE_URL` | optional gateway / proxy URL; blank = SDK default |
| `LLM_MODEL` | extraction model. Default `claude-sonnet-5-5`. `claude-opus-5-5` is the more capable (and more expensive) option |
| `LLM_EXPLAIN_MODEL` | explanation model. Default `claude-haiku-5-5` |
| `LLM_TIMEOUT_S` | extraction timeout **per attempt** (default 25 s) |
| `LLM_EXPLAIN_TIMEOUT_S` | explanation timeout per attempt (default 8 s) |
| `LLM_MAX_RETRIES` | SDK retries (connection errors, 408/409/429/5xx/529, honouring `retry-after`) before falling back (default 1) |
| `LLM_EXTRACT_DEADLINE_S` | overall extraction deadline, retries included (default 50 s). When it passes, the model call is cancelled and the rules result is returned (`llmError: "timeout"`) |
| `LLM_EXPLAIN_DEADLINE_S` | overall explanation deadline (default 20 s). When it passes, the deterministic template is returned |
| `LLM_FALLBACK_CACHE_TTL_S` | how long a rules result used because the model failed stays cached (default 600 s) |
| `LLM_MAX_TOKENS` | extraction output cap (default 4096). Sonnet / Opus 5.5 think adaptively by default and thinking counts toward `max_tokens`. A `max_tokens` stop is logged as `anthropic extract truncated … max_tokens=N` and reported as `llmError: "truncated"`. If that recurs, raise this cap |
| `LLM_EXPLAIN_MAX_TOKENS` | explanation output cap (default 400). Raise it if the explain model is a thinking model |
| `LLM_PROMPT_CACHE` | put `cache_control: ephemeral` on the static system prompt (default `true`) |

**Time budget.** The core API (`services/api/app/services/llm_client.py`) waits 60 s for extraction and 30 s for
explanations. This service stays inside those limits: `timeout × (retries + 1) ≤ deadline < caller limit`
(25 × 2 = 50 ≤ 50 < 60 and 8 × 2 = 16 ≤ 20 < 30 by default). The deadline clock starts when the request arrives,
and the service returns its fallback in time, so the caller gets an answer before it gives up. Startup validates
the budget: staging / production refuse to start if it doesn't fit, and development / test log a warning.

Startup validation: if the selected provider has no credentials, the service **refuses to start in `staging` /
`production`**; in `development` / `test` it logs a warning and runs as `none`, and `/healthz` shows
`"llm": "disabled", "llmConfigured": false`.

### How it calls Claude

* **Payslip extraction.** The file is sent as-is: a PDF as a base64 `document` block (Claude reads both the text and
  the page images, so scanned PDFs work), an image as a base64 `image` block, and plain text as a text block. The reply
  is constrained with **structured outputs**, `output_config = {"format": {"type": "json_schema", "schema": PAYSLIP_SCHEMA}}`
  (`app/extract/schema.py`), and then re-checked against the schema before use. The rules parser independently reads
  the PDF text layer, and money figures that disagree become warnings and lower the confidence (`reconcile`).
* **Explanations.** A plain message using `app/prompts/anika_explain.md` with customer-safe facts only. Replies are
  screened for banned phrases (approval promises, "guaranteed", …), and the estimate disclaimer is appended if missing.
* **Prompt caching.** Each system prompt carries `cache_control: {"type": "ephemeral"}`. The current prompts are
  shorter than the minimum cacheable length (512 tokens on Sonnet / Opus 5.5, 4096 on Haiku 4.5), so the API currently
  processes them uncached. This produces no error, and caching starts automatically if the prompts grow. Usage logs show
  `cache_write` / `cache_read`.
* **No `temperature` / `thinking` parameters.** Sonnet / Opus 5.5 reject non-default sampling values, and they think
  adaptively by default (Sonnet 5.5 and Opus 5.5 reject `thinking: disabled`). Thinking blocks are ignored, and only
  text blocks are parsed.
* **Fallbacks.** Model failures never become a 500. Timeouts, connection errors, 429 / 529 / 5xx after retries, other
  4xx, `refusal` / `max_tokens` stops, invalid JSON and schema-invalid replies all raise `ProviderError` with a reason
  code, and the overall deadline does the same (`timeout`). Extraction then returns the rules-parser result and
  explanations return the deterministic template. Images over the API's 10 MB (base64) limit are not sent.
* **Result flags** (additive keys; the existing response shape is unchanged): `llmStatus` is `ok` (the model's reading
  was used), `fallback` (the model failed, and `llmError` holds `rate_limited` / `overloaded` / `timeout` / `connection`
  / `server_error` / `auth` / `rejected` / `too_large` / `refusal` / `truncated` / `invalid_output` / `error`) or
  `off` (no model configured). `method` is unchanged (`llm`, `llm+rules`, `text-parser`, `none`).
* **Cache.** Extraction results are cached in Redis under `payslip:{promptVersion}:{provider}:{model}:{sha256}`
  (`CACHE_TTL_S`, 30 days). A rules fallback caused by a model failure is cached under
  `payslip:{promptVersion}:{provider}:{model}:fallback:{sha256}` for only `LLM_FALLBACK_CACHE_TTL_S` (10 min). A
  retry from the core API within that window gets the same result without billing the model again, and a later
  upload of the same file retries the model.

### Schema limits

Claude structured outputs allow at most **16 union-typed (nullable) parameters** per request. `PAYSLIP_SCHEMA` uses
exactly 16. When adding a field, make it non-nullable or remove another nullable one. Keywords such as
`minimum` / `maximum` / `pattern` are not supported, so range checks stay in `_clean` / `_sanity`.

## Logging and privacy

Payslips and application facts are personal and credit-related information about Australian applicants (Privacy
Act / APPs).

* Logs carry only a pseudonymous document ref (a sha256 prefix), size, media type, model, latency, stop reason, token
  usage and request id. They never include document content, extracted fields, facts or prompts. Error logs carry only
  the exception class, HTTP status and request id, and schema failures name only the offending field names.
* At DEBUG / INFO the SDK and HTTP-client loggers (`anthropic*`, `openai*`, `httpx*`, `httpx2*`, `httpcore*`,
  `httpcore2*`) log full request bodies, including base64 payslips. `app/logsafety.py` does the following at
  startup, and again after a provider module is loaded:
  * it imports the SDKs first, so their own `ANTHROPIC_LOG` / `OPENAI_LOG` handling has already run;
  * it sets those loggers to WARNING;
  * it attaches a filter that drops their records below WARNING to every one of those loggers and to the service's
    root handlers.

  The filters keep dropping those records if something later lowers the loggers' levels again (for example, the
  SDK's `setup_logging()`), whatever `LOG_LEVEL` is. A test runs an extraction with `ANTHROPIC_LOG=debug` and the
  root logger at DEBUG, then checks the logs for the payload and the fields. Handlers that other code adds to SDK
  loggers directly are not covered.
* `ANTHROPIC_LOG` / `OPENAI_LOG` set to `debug` or `info`: the service refuses to start in staging / production
  and logs a warning in development / test.
* Before production, confirm with your privacy and compliance team the Anthropic commercial terms that apply to the API
  organisation: data retention (and whether a zero-data-retention arrangement applies), processing locations, and
  APP 8 cross-border disclosure. `LLM_PROVIDER=none` keeps all processing inside this service.

## Optional alternative: OpenAI / Azure OpenAI

`LLM_PROVIDER=openai` (`OPENAI_API_KEY`, optional `OPENAI_BASE_URL`, `OPENAI_ORG_ID`) or `LLM_PROVIDER=azure`
(`AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_API_VERSION`) use `app/providers/openai_provider.py`
(Chat Completions with strict `json_schema`; text PDFs send the text layer, and scans are sent as a `file` part unless
`LLM_PDF_FILE_INPUT=false`). Set `LLM_MODEL` / `LLM_EXPLAIN_MODEL` to your model or Azure deployment names. The
fallbacks, flags and logging rules are the same.

## Development

```bash
cd services/llm
UV_PROJECT_ENVIRONMENT=.venv uv sync --frozen     # locked deps (uv.lock), incl. dev tools
cp .env.example .env                              # set ANTHROPIC_API_KEY, or LLM_PROVIDER=none for offline work
.venv/bin/uvicorn app.main:app --port 8090 --reload
.venv/bin/python -m pytest -q      # tests use mocked HTTP transports — no network, no API key
.venv/bin/ruff check . && .venv/bin/ruff format --check .
```

Tests: `tests/test_anthropic.py` (Claude provider, config validation, fallbacks, log privacy), `tests/test_service.py`
(pipeline, HTTP, cache, OpenAI / Azure provider), `tests/test_rules_parity.py` (rules parser vs the browser).
