# Lumio demo build (runs entirely in the browser)

A preview build of the customer journey **and** the staff assessment console that needs no server:
`apps/web/dist-demo/` is a static site. Every API call is answered inside the browser tab by the
Lumio API's **own Python code** (the decision-of-record engines, journey rules, mandatory fields,
Aion sections, customer view), running on [Pyodide](https://pyodide.org) (CPython compiled to
WebAssembly) in a Web Worker. The production app is unchanged: production and customer builds
contain no demo or Pyodide code.

## What runs where

```
apps/web (React, demo mode)
  src/integrations/lumio/client.ts   call() → send(): fetch, or in the demo build src/demo/transport.ts
  src/demo/boot.ts                   starts the engine at page load, "Getting Anika ready… 42%", Reset demo
  src/demo/engine.ts, worker.ts      Web Worker: loads pyodide/ (published next to the page), unpacks
                                     pyodide/lumio-python.zip, calls app.demo.runtime.handle(...)
services/api/app/demo                the API surface in memory: handle(method, path, headers, body)
  runtime.py                         Runtime: in-memory records, hardening, engines, saves, submit, parties
  routes/*.py                        one module per API router (app/api/v1/*.py), same paths and statuses
  openapi.py                         request checks and response shaping from contracts/api/openapi.json
  http.py, store.py                  route table / multipart / error envelope; the in-memory "tables"
  llm.py                             the LLM service's rules parser (pypdf) and Anika templates, rules-only
services/api/scripts/demo_bundle.py  packages the Python above (+ contracts, pypdf, the Sydney tz file)
```

The demo reuses, unchanged, `app/engine/**`, `app/services/customer_view.py` / `customer_copy.py`,
`app/validation/requirements.py`, `app/aion/mapping.py` / `schema.py`, and the pure rules the API itself
now calls: `app/services/journey_core.py` (hardening, engines, mandatory fields, section versions,
save / submit preconditions, credit-check readiness, Anika facts), `party_rules.py`, `document_rules.py`,
`workflow_rules.py`, `abr_register.py` (the dev ABN register), `app/core/access.py` (resume tokens,
party links, portal sessions, staff roles), `app/core/errors.py` and the simulated bureau
(`app/services/bureau.py` `_simulated`). Customer-facing error copy therefore exists once.

`services/api/tests/demo` holds the demo to the real API: the same requests go to the API on the
integration harness (Postgres + Redis) and to the demo runtime, and responses must match for
estimates (14 fixture journeys), journey saves through Your matches, resume, credit check, submit,
documents with verified payslips, the director portal end to end, the staff console routes and the
error cases. They also check the sample payslips are extracted exactly as the LLM service does with
no model, every API call in `apps/web/src/integrations` has a demo route, every demo route is in the
contract, the runtime imports nothing a browser lacks, and the zip runs with only the standard library.

## Build and run

Needs Node, Python 3.11+ (`python3`, or set `PYTHON`) and pypdf from `make setup` (the LLM service's
virtualenv; or set `LUMIO_PYPDF_DIR`).

```bash
cd apps/web
npm run build:demo            # → dist-demo/ (index.html; relative paths, works from any URL path)
cd dist-demo && python3 -m http.server 8765    # any static host; open http://localhost:8765/
npm run dev:demo              # the same with hot reload (vite --mode demo)
```

Settings are in `apps/web/.env.demo` (`VITE_DEMO_RUNTIME=pyodide`, `VITE_DEMO=on`, the staff console on
but closed). It must be served over HTTP(S) (not `file://`: workers and WebAssembly need an origin).
The page fetches only its own files: Pyodide 0.29.5 (`pyodide.mjs`, `pyodide.asm.js/.wasm`,
`python_stdlib.zip`, `pyodide-lock.json`, from the `pyodide` npm package) and `lumio-python.zip`, all
under `pyodide/`. No package wheels are loaded (pypdf is pure Python and travels in the zip; no Pydantic).

Size: about 15 MB in all (Pyodide 12.3 MB, of which `pyodide.asm.wasm` 8.6 MB is the largest file;
Python bundle 0.6 MB; app 2.3 MB). Python is ready about 4 s after the first screen on a local server
(the first screen is usable immediately; calls wait for Python).

**Hosts that won't serve `.zip` files** (claude.ai artifacts): `npm run build:artifact` builds
`dist-artifact/`, the same demo with each archive shipped as base64 text (`pyodide/<name>.zip.b64.txt`,
about a third larger) that the worker decodes in memory before Pyodide reads it. It has been tested under
a strict content security policy (same origin only, plus `'wasm-unsafe-eval'` for WebAssembly).

End to end, with every other host blocked:

```bash
python3 apps/web/tests/e2e/journey_api.py --demo http://localhost:8765/ [--only customer --only business]
```

## Using it

* **Customer journey:** complete as normal; **Try sample payslips** or uploading
  `apps/web/public/samples/*.pdf` shows a real extraction. Directors and joint applicants: use
  **Open their page (demo)** and the code shown (the portal opens in the same tab; the browser's Back button returns to the journey).
* **Staff console:** the **Assessment console** button in the top bar. It is signed in as the demo
  manager (`demo-staff`), so pricing controls can be changed and every estimate recalculates.
* **Reset demo** (bottom left) starts again with a new application.

## Limits

* **In memory, one tab.** Everything lives in the worker: a reload (or Reset demo) starts again, and a
  portal link opened in another tab or device doesn't work. Nothing is sealed or sent anywhere.
* **Sample providers:** simulated credit bureau (score from name + date of birth), the fictional ABN
  register, sample vehicle catalogue and demo directors; invites and Create account send no email or SMS (the invite link and
  code, and the Create account codes, are shown on screen in the demo only). Address search uses OpenStreetMap, which is a network call, so on a host that blocks it use
  **Enter it yourself**.
* **Anika is rules only:** payslips are read by the LLM service's rules parser (text-layer PDFs; scans
  and photos come back as "needs review"), explanations are its fixed templates. No model is called.
* **Connect your bank** uses the simulated open banking provider, labelled on screen: no bank is contacted.
* **Not included:** rate limiting, the credit-queue workflow (assign, stage, notes, timeline), jobs, a real open
  banking provider and staff re-extraction routes. Engine runs are slower than on the server (CPython in
  WebAssembly), which the debounced estimates absorb.

## Adding a route

When the API gains an endpoint the web calls (`tests/demo/test_routes.py` fails until it is covered):

1. Keep the rule in a pure module (`app/services/*_core.py` / `*_rules.py`, `app/core/access.py`) that
   the API route calls, so the demo calls the same code. No SQLAlchemy, Redis, httpx, FastAPI or Pydantic.
2. `make openapi`, so the route is in `contracts/api/openapi.json`.
3. Add the handler to the module in `services/api/app/demo/routes/` that matches the API router:

   ```python
   @route("POST", "/v1/applications/{app_id}/account/code", status=202)   # the API's path and status
   def send_account_code(rt: Runtime, req: Request, app_id: str) -> dict[str, Any]:
       app = rt.applicant_app(req, app_id)        # access first, as the API's dependencies
       body = req.body                            # checked against the contract (422 like FastAPI)
       ...                                        # the same rule functions, state on rt.store
       return {...}                               # shaped by the response model automatically
   ```

   Return a dict (shaped by the contract), or `rt.remember(...)` / `Response(...)` where the API returns
   a `JSONResponse` itself. Keep new records on `rt.store` (`app/demo/store.py`).
4. If it imports a module the bundle doesn't have, add it to `API_MODULES` in
   `services/api/scripts/demo_bundle.py` (`tests/demo/test_bundle.py` will say so).
5. Add a parity case to `tests/demo/test_parity.py`.
