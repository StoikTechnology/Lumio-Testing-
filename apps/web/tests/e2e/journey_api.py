"""End-to-end: the web builds driving the real Lumio API (no engines in the browser).

Scenarios (all by default; pick with --only):

  customer   customer build — (a) a fresh consumer car loan typed in screen by screen. Anika Live
             must show potential lenders computed by the API while typing; Continue through
             to Your matches, pick a lender (submits), create an account, upload a sample
             payslip on Upload documents and see the API's extraction (LLM service, rules
             parser), connect a bank, then Verification status and the Dashboard.
  couple     customer build — (b) a personal loan for a de facto couple whose partner's income helps
             with living expenses (partner details), through Your matches and Create account to
             Upload documents, which must ask for the partner's payslips.
  joint      customer build — (c) a caravan (asset) loan with a joint applicant: send the joint link
             (POST /parties), open the joint applicant's private portal with the dev token + code
             (wrong code first), complete it, and finish the main applicant's journey to Your
             matches. The staff API must show the joint party as completed.
  business   customer build — (d) business use, delivery van; the business details are entered
             MANUALLY (ABN, legal entity name, structure, address and industry — as when the ABR is
             down or the ABN isn't found); on Directors and guarantors add a second director, check
             the inline errors and the 100% shareholding total, and send their secure link (POST /parties); business financials, assets and debts; the applicant
             director's own steps through Your matches to the Dashboard; and the other director's
             private portal. The staff API must show the invited party and an unverified ABN (the
             API verifies ABNs itself — never the browser's facts).
  underage   customer build — applicants must be 18 or older: Eligibility without "I'm 18 or older"
             ticked and Your profile with a date of birth under 18 each show Anika's suggestions (the
             date they turn 18, saving, the National Debt Helpline and Moneysmart) and keep Continue
             blocked with a clear reason. Screenshots at desktop 1440 and phone 390.
  staff      staff build — sign in to the assessment console with a staff token, load the
             "Verified — shortlisted" demo customer, walk every screen with Continue, submit,
             and check the console renders the full assessment (lender matrix, pricing,
             decision, Aion record). The staff API must show the application at stage "new".

--capture DIR saves, for every screen and key state (validation shown after Continue with missing
answers, Anika Live open, modals, the phone Anika sheet and navigation drawer), screenshots at desktop
1440×900 and phone 390×844 (viewport grown to the page height, capped at 4000px) named
<flow>-<NN>-<screen>-<desktop|phone>.png, and runs axe-core (wcag2a, wcag2aa, wcag21aa; `npm i -D
axe-core` in apps/web) on each, writing DIR/axe.json, DIR/console.log (console errors, failed requests,
notes) and DIR/timings.tsv (seconds per Continue).

Fails on any page error, unexpected API error, or internal credit-policy detail (risk grades,
scores, bureau names, policy-fit numbers, rate build-up, pricing controls) in any estimate the
browser receives.

Needs the API (+ worker), the LLM service and both web builds pointed at the API, e.g.:

    # API (dev DB, migrated) and worker
    cd services/api && DATABASE_URL=postgresql+asyncpg://lumio:lumio@localhost:5432/lumio .venv/bin/alembic upgrade head
    DATABASE_URL=... DATA_KEYS=k1:$(python3 -c "print('ab'*32)") CORS_ORIGINS=http://localhost:5181,http://localhost:5182 \\
        LLM_SERVICE_URL=http://localhost:8091 .venv/bin/uvicorn app.main:app --port 8000   # and: .venv/bin/python -m app.worker
    # LLM service, rules only
    cd services/llm && LLM_PROVIDER=none .venv/bin/uvicorn app.main:app --port 8091
    # web: staff build on 5181, customer build on 5182
    cd apps/web && VITE_LUMIO_API_URL=http://localhost:8000 npx vite --port 5181
    cd apps/web && VITE_LUMIO_API_URL=http://localhost:8000 npx vite --mode customer --port 5182
    # run (Python Playwright + Chromium)
    python3 apps/web/tests/e2e/journey_api.py --staff-web http://localhost:5181 --web http://localhost:5182 --api http://localhost:8000
    # API needs STAFF_TOKENS=dev-staff-token:Dev Manager:manager; add --capture DIR for the audit screenshots

Exit code 0 on success; screenshots go to $E2E_OUT (default: a temp dir).

--demo URL drives the in-browser demo build instead (npm run build:demo; serve dist-demo, e.g.
`python3 -m http.server 8765` in apps/web/dist-demo; docs/DEMO.md): no API, LLM service or dev
servers. Every request that isn't to the demo's own host is blocked, the API traffic is read from
the demo transport (window.__lumioDemoTap), the staff record from the in-browser API, and the
director / joint applicant portals open in the same tab (the demo keeps its data in that tab).

    python3 apps/web/tests/e2e/journey_api.py --demo http://localhost:8765/ [--only customer --only business]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from typing import Any

from playwright.async_api import Browser, Page, async_playwright

# Internal credit-policy detail that must never reach the customer's browser
# (services/api/tests/customer_safety.py has the full list).
LEAKS = [re.compile(p, f) for p, f in (
    (r"\bgrade [A-E]\b", re.I), (r"\d+/100", 0), (r"equifax|\billion\b|experian", re.I), (r"bureau", re.I), (r"score", re.I),
    (r"into band", re.I), (r"Locked", 0), (r"rateFlex", 0), (r"HOUSE", 0), (r"property-backed|homeowner", re.I),
    (r"Policy fit|Rate call|rate drivers|quote before presenting", re.I),
)]  # fmt: skip

FIRST_SCREEN = "Personal or business"
LAST_SCREEN = "Your matches"
SAMPLE = Path(__file__).resolve().parents[2] / "public" / "samples" / "payslip-sample-1.pdf"


DEMO_API = "https://api.demo.invalid"  # apps/web/.env.demo VITE_LUMIO_API_URL (never contacted)
DEMO_STAFF_TOKEN = "demo-staff"
DEMO: dict[str, Any] = {"on": False, "origin": ""}
TAPS: dict[int, list[Any]] = {}  # page id → Runs listening (the newest gets the demo's API traffic)


class DemoResponse:
    """The demo transport's report of one API call, shaped like the Playwright response Run expects."""

    def __init__(self, call: dict[str, Any]):
        self.url = f"{DEMO_API}{call['path']}"
        self.status = call["status"]
        self.request = type("Req", (), {"method": call["method"]})()
        self._body = call["body"]

    async def json(self) -> Any:
        return self._body


async def demo_get(page: Page, token: str, path: str) -> Any:
    r = await page.evaluate("([p, t]) => window.__lumioDemo.request('GET', p, { Authorization: `Bearer ${t}` })", [path, token])
    if r["status"] != 200:
        raise AssertionError(f"GET {path} → {r['status']} {r['body']}")
    return r["body"]


class OfflineBrowser:
    """Demo mode: every page gets its own context where only the demo's host can be reached."""

    def __init__(self, browser: Browser, origin: str):
        self.browser, self.origin = browser, origin.rstrip("/")

    async def new_context(self, **kw: Any) -> Any:
        ctx = await self.browser.new_context(**kw)

        async def only_demo(route: Any) -> None:
            if route.request.url.startswith(self.origin):
                await route.continue_()
            else:
                NOTES.append(f"demo: blocked {route.request.url[:160]}")
                await route.abort()

        await ctx.route("**/*", only_demo)
        return ctx

    async def new_page(self, **kw: Any) -> Page:
        ctx = await self.new_context(**kw)
        page: Page = await ctx.new_page()

        async def tap(call: dict[str, Any]) -> None:
            for run in TAPS.get(id(page), [])[-1:]:
                run._response(DemoResponse(call))

        await page.expose_function("__lumioDemoTap", tap)
        return page

    async def close(self) -> None:
        await self.browser.close()


def staff_get(api: str, token: str, path: str) -> Any:
    req = urllib.request.Request(f"{api}{path}", headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.loads(res.read())


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


AXE_JS = Path(__file__).resolve().parents[2] / "node_modules" / "axe-core" / "axe.min.js"
AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa"]
VIEWPORTS = {"desktop": (1440, 900), "phone": (390, 844)}
MAX_SHOT_H = 4000


class Run:
    """One browser page with error capture, screenshot helpers and (with --capture) a per-screen audit capture."""

    def __init__(self, page: Page, api: str, out: str, name: str, capture: str | None = None):
        self.page, self.api, self.out, self.name, self.capture = page, api, out, name, capture
        self.problems: list[str] = []
        self.page_errors: list[str] = []
        self.api_failures: list[str] = []
        self.console_errors: list[str] = []
        self.estimates: list[Any] = []
        self.invites: list[dict[str, Any]] = []
        self.timings: list[tuple[str, float]] = []
        self.summary_text = ""  # Final summary's text (walk_to_matches)
        self.n = 0
        page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        page.on("response", self._response)
        TAPS.setdefault(id(page), []).append(self)

        page.on("requestfailed", lambda q: self.console_errors.append(f"[requestfailed] {q.url[:160]} {q.failure}"))
        page.on("console", lambda m: self.console_errors.append(f"[{m.type}] {m.text[:300]}") if m.type in ("error", "warning") else None)

    async def check_estimates(self) -> int:
        """Scan every customer estimate / journey response the browser received for internal policy detail."""
        n = 0
        for res in self.estimates:
            try:
                data = await res.json()
            except Exception:  # noqa: BLE001 — body gone (navigation); nothing to scan
                continue
            # Journey saves also return the customer's own credit-check summary (score band + bureau,
            # disclosed by law) next to the assessment; only the assessment is the customer view.
            view = data.get("assessment", data) if isinstance(data, dict) else data
            if view is None:
                continue
            body = json.dumps(view, ensure_ascii=False)
            n += 1
            for rx in LEAKS:
                if m := rx.search(body):
                    self.problems.append(f"customer view leak {rx.pattern!r} in {res.url}: …{body[max(0, m.start() - 50):m.end() + 50]}…")
        return n

    def _response(self, r: Any) -> None:
        if r.url.startswith(self.api) and r.status == 200 and r.request.method in ("POST", "PUT") and (
            r.url.endswith("/estimate") or r.url.endswith("/journey") or r.url.endswith("/submit")
        ):
            self.estimates.append(r)
        if r.url.startswith(self.api) and r.status == 201 and r.url.endswith("/parties"):
            self.invites.append(r)
        if not r.url.startswith(self.api) or r.status < 400:
            return
        # Anika explanations need an LLM (rules-only service answers 503 → the UI keeps its template text).
        if r.status == 503 and "/anika/" in r.url:
            return
        # Create account enters a wrong code on purpose first (the API must refuse it).
        if r.status == 401 and r.url.endswith("/account/verify"):
            return
        # A screen saved with answers the API rejects shows "Couldn't save" — reported separately below.
        self.api_failures.append(f"{r.request.method} {r.url} → {r.status}")

    async def last_invite(self) -> dict[str, Any]:
        """The newest party invite the API answered (dev responses carry devPartyToken / devCode)."""
        for _ in range(50):
            if self.invites:
                break
            await self.page.wait_for_timeout(200)
        if not self.invites:
            raise AssertionError("no POST /parties response seen")
        data: dict[str, Any] = await self.invites[-1].json()
        return data

    async def shot(self, label: str, full: bool = False) -> str:
        path = os.path.join(self.out, f"{self.name}-{label}.png")
        await self.page.screenshot(path=path, full_page=full)
        return path

    # ── audit capture (--capture DIR) ────────────────────────────────────────────
    async def _axe(self) -> list[dict[str, Any]]:
        if not await self.page.evaluate("() => typeof window.axe !== 'undefined'"):
            await self.page.add_script_tag(path=str(AXE_JS))
        result: list[dict[str, Any]] = await self.page.evaluate(
            """async (tags) => {
                const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
                return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
                    targets: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }));
            }""",
            AXE_TAGS,
        )
        return result

    async def snap(self, screen: str, *, full: bool = True, widths: tuple[str, ...] = ("desktop", "phone"), axe: bool = True) -> None:
        """Screenshot this state at desktop and phone width (viewport grown to the page height, capped) and run axe.

        full=False keeps the normal viewport height (modals, sheets and drawers that are centred in the viewport).
        """
        if not self.capture:
            return
        self.n += 1
        base = f"{self.name}-{self.n:02d}-{slug(screen)}"
        page = self.page
        restore = page.viewport_size or {"width": 1440, "height": 900}
        for tag in widths:
            w, h = VIEWPORTS[tag]
            await page.set_viewport_size({"width": w, "height": h})
            await page.wait_for_timeout(450)
            if full:
                await page.evaluate("() => window.scrollTo(0, 0)")
                height = await page.evaluate("() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)")
                height = min(max(int(height), h), MAX_SHOT_H)
                if height != h:
                    await page.set_viewport_size({"width": w, "height": height})
                    await page.wait_for_timeout(300)
            path = os.path.join(self.capture, f"{base}-{tag}.png")
            await page.screenshot(path=path)
            if axe and AXE_JS.exists():
                try:
                    found = await self._axe()
                    AXE_RESULTS.setdefault(base, {})[tag] = found
                except Exception as e:  # noqa: BLE001 — record and keep going
                    AXE_RESULTS.setdefault(base, {})[tag] = [{"id": "axe-error", "impact": None, "help": str(e)[:200], "count": 0, "targets": []}]
        await page.set_viewport_size(restore)
        await page.wait_for_timeout(250)

    async def blocked(self, screen: str) -> None:
        """Press Continue with required answers missing and capture the validation state (stays on the screen)."""
        if not self.capture:
            return
        before = await self.title()
        btn = self.page.locator("button.btn-primary:visible").last
        if await btn.is_disabled():
            NOTES.append(f"{self.name}: Continue is disabled on an empty {before!r} (no explanation of what's missing)")
            return
        await btn.click()
        await self.page.wait_for_timeout(700)
        if await self.title() != before:
            NOTES.append(f"{self.name}: Continue on an empty {before!r} moved on to {await self.title()!r} (nothing required)")
            await self.page.locator("button.btn-ghost:visible").last.click()
            await self.page.wait_for_timeout(600)
            return
        await self.snap(f"{screen}-errors")

    async def title(self) -> str:
        return (await self.page.locator(".topbar-title").inner_text()).strip()

    async def save_label(self) -> str:
        loc = self.page.locator(".save-indicator")
        return (await loc.inner_text()).strip() if await loc.count() else ""

    async def wait_saved(self, timeout_ms: int = 20000) -> str:
        waited = 0
        while waited < timeout_ms:
            label = await self.save_label()
            if label in ("Saved", "Couldn't save"):
                return label
            await self.page.wait_for_timeout(200)
            waited += 200
        return await self.save_label()

    async def cont(self, expect_saved: bool = True) -> None:
        """Press the visible primary button (Continue) and wait for the save to settle."""
        before = await self.title()
        btn = self.page.locator("button.btn-primary:visible").last
        t0 = time.monotonic()
        await btn.click()
        await self.page.wait_for_timeout(500)
        # The portal saves in the background and has no save indicator: don't wait for one there.
        label = await self.wait_saved() if expect_saved or await self.page.locator(".save-indicator").count() else ""
        self.timings.append((before, time.monotonic() - t0))
        if await self.title() == before:
            await self.shot(f"stuck-{before.replace(' ', '-').lower()}", full=True)
            missing = await self.page.locator(".btn-missing").inner_text() if await self.page.locator(".btn-missing").count() else ""
            raise AssertionError(f"stuck on {before!r} (save: {label!r}) {missing}")
        if expect_saved and label != "Saved":
            self.problems.append(f"after {before!r} the save indicator shows {label!r}")

    async def wait_for(self, selector: str, timeout_ms: int = 15000) -> None:
        await self.page.locator(selector).first.wait_for(state="visible", timeout=timeout_ms)

    def finish(self) -> list[str]:
        if self.capture:
            CONSOLE_LOG.extend(f"{self.name}: {c}" for c in self.console_errors)
            TIMINGS.extend((self.name, s, t) for s, t in self.timings)
        return self.problems + [f"page error: {e}" for e in self.page_errors] + [f"API error: {e}" for e in self.api_failures]


AXE_RESULTS: dict[str, dict[str, list[dict[str, Any]]]] = {}
CONSOLE_LOG: list[str] = []
NOTES: list[str] = []
TIMINGS: list[tuple[str, str, float]] = []


async def tick_eligibility(r: Run) -> None:
    """Each eligibility card is a label around a real checkbox (DS-14): click the label to tick it."""
    cards = r.page.locator(".elig-card")
    for i in range(await cards.count()):
        if not await cards.nth(i).locator("input[type=checkbox]").is_checked():
            await cards.nth(i).locator(".elig-card-main").click()


async def tick_privacy(r: Run) -> None:
    boxes = r.page.locator(".check-item .check-box")
    for i in range(await boxes.count()):
        if "checked" not in (await boxes.nth(i).get_attribute("class") or ""):
            # centre it first: the floating Continue bar covers the bottom of the viewport
            await boxes.nth(i).evaluate("e => e.scrollIntoView({ block: 'center', behavior: 'instant' })")
            await boxes.nth(i).click()


async def pick_dob(r: Run, year: str = "1990") -> None:
    """Date of birth: three numeric fields, DD / MM / YYYY (PF-8). Focus moves on as each is complete."""
    p = r.page
    if await p.locator("#dob-day").input_value():
        return
    await p.locator("#dob-day").fill("03")
    await p.locator("#dob-month").fill("05")
    await p.locator("#dob-year").fill(year)


async def choose_household(r: Run) -> None:
    """Residency, relationship, dependants and living situation start unanswered (DS-7): choose them."""
    p = r.page
    if not await p.locator('[data-req="residency"] input:checked').count():
        await p.locator('[data-req="residency"]').get_by_text("Australian citizen", exact=True).click()
    if not await p.locator('[data-req="relationship"] input:checked').count():
        await p.locator('[data-req="relationship"]').get_by_text("Single", exact=True).click()
    await p.locator('[data-req="dependants"]').get_by_role("button", name="0", exact=True).click()
    await p.locator('[data-req="living"]').get_by_role("button", name="Living with family", exact=True).click()


async def choose_purchase(r: Run) -> None:
    """Asset loans: where it's bought from and whether it's been found start unanswered (DS-7)."""
    p = r.page
    await p.locator('[data-req="purchase-type"]').get_by_text("Dealership", exact=True).click()
    await p.locator('[data-req="vehicle-found"]').get_by_text("Not yet, I'm still looking", exact=True).click()


async def fill_address(r: Run) -> None:
    p = r.page
    await p.get_by_text("Enter it yourself").click()
    await p.get_by_placeholder("For example, 123 George Street").fill("12 Example Street")
    await p.get_by_placeholder("For example, Brisbane").fill("Brisbane")
    box = p.locator(".manual-address-box")
    if await box.locator("select").count():
        await box.locator("select").first.select_option(index=1)
    await p.get_by_placeholder("For example, 4000").fill("4000")
    await r.snap("profile-manual-address")
    await box.get_by_role("button", name="Use this address").click()


async def fill_employment(r: Run) -> None:
    p = r.page
    await p.locator("[data-req=employment], .emp-type-grid").get_by_text("Full time", exact=True).first.click()
    await p.locator('[data-req="employer-full-time"] input').first.fill("ACME Logistics Pty Ltd")
    await p.locator("#employer-phone-full-time").fill("0731234567")
    years = p.get_by_placeholder("Years")
    for i in range(await years.count()):
        if await years.nth(i).is_visible() and not await years.nth(i).input_value():
            await years.nth(i).fill("4")


async def fill_middle_name(r: Run, middle: str | None) -> None:
    """First, middle, last name: type a middle name, or tick "I don't have a middle name" (one or the other is required)."""
    p = r.page
    box = p.locator('[data-req="middle-name"]')
    if middle:
        await box.locator("#profile-middle").fill(middle)
    elif not await box.locator("input[type=checkbox]").is_checked() and not await box.locator("#profile-middle").input_value():
        await box.get_by_text("I don't have a middle name", exact=True).click()
        if not await box.locator("#profile-middle").is_disabled():
            r.problems.append("ticking I don't have a middle name doesn't turn off the middle name field")


async def fill_profile(r: Run, first: str, last: str, names: bool = True, middle: str | None = None) -> None:
    p = r.page
    if names:
        await p.get_by_placeholder("First name").fill(first)
        await p.get_by_placeholder("Last name").fill(last)
    await fill_middle_name(r, middle)
    await pick_dob(r)
    await choose_household(r)
    await p.locator("#profile-mobile").fill("412345678")
    email = p.locator("input[type=email]").first
    if not await email.input_value():
        await email.fill(f"{first.lower()}@example.com")
    await fill_address(r)
    await fill_employment(r)


async def fill_income(r: Run, annual: str) -> None:
    p = r.page
    await p.locator('[data-req="income-types"]').get_by_text("Wage", exact=False).first.click()
    block = p.locator('[data-req="income-wage"]')
    await block.locator("input").first.fill(annual)
    sel = block.locator("select")
    if await sel.count():
        await sel.first.select_option(label="Annually")
    else:
        await block.get_by_text("Annually", exact=False).first.click()


async def anika_sheet(r: Run, screen: str) -> None:
    """Phone: open the Anika Live sheet from its floating button, capture it, close it."""
    if not r.capture:
        return
    p = r.page
    restore = p.viewport_size or {"width": 1440, "height": 900}
    await p.set_viewport_size({"width": 390, "height": 844})
    await p.wait_for_timeout(400)
    if await p.locator(".al-fab").is_visible():
        await r.snap(f"{screen}-anika-fab", full=False, widths=("phone",), axe=False)
        await p.locator(".al-fab").click()
        await p.locator(".al-sheet").wait_for(state="visible", timeout=5000)
        await p.wait_for_timeout(400)
        await r.snap(f"{screen}-anika-sheet", full=False, widths=("phone",))
        await p.locator(".al-sheet .al-close").click()
    else:
        r.problems.append(f"no Anika Live button on phone on {screen}")
    await p.set_viewport_size(restore)


async def phone_menu(r: Run, screen: str) -> None:
    """Phone: open the navigation drawer, capture it, close it."""
    if not r.capture:
        return
    p = r.page
    restore = p.viewport_size or {"width": 1440, "height": 900}
    await p.set_viewport_size({"width": 390, "height": 844})
    await p.wait_for_timeout(300)
    await p.locator(".topbar-hamburger").click()
    await p.wait_for_timeout(500)
    await r.snap(f"{screen}-phone-menu", full=False, widths=("phone",))
    await p.keyboard.press("Escape")
    await p.wait_for_timeout(300)
    overlay = p.locator(".sidebar-overlay")
    if await overlay.count():
        NOTES.append(f"{r.name}: Escape doesn't close the phone navigation drawer")
        await overlay.click(position={"x": 370, "y": 420}, force=True)
        await p.wait_for_timeout(300)
    await p.set_viewport_size(restore)
    await p.wait_for_timeout(300)


async def answer_explicitly(r: Run, t: str, prefix: str = "") -> bool:
    """Assets, Liabilities and Living expenses need an explicit answer (PF-9, DS-7). Returns True when handled."""
    p = r.page
    if t == "Assets" and not await p.locator('[data-req="assets"] .al-card.on').count():
        await r.snap(f"{prefix}{t}")
        await r.blocked(f"{prefix}{t}")
        await p.get_by_text("I don't have any assets", exact=True).click()
        await r.snap(f"{prefix}{t}-none")
        return True
    if t == "Liabilities" and not await p.locator('[data-req="liabilities"] .al-card.on').count():
        await r.snap(f"{prefix}{t}")
        await p.get_by_text("I don't have any debts", exact=True).click()
        await r.snap(f"{prefix}{t}-none")
        return True
    if t == "Living expenses":
        await r.snap(f"{prefix}{t}")
        await r.blocked(f"{prefix}{t}")
        await p.get_by_role("button", name="Use Anika's suggestions").click()
        box = p.locator('[data-req="expenses-confirm"] .check-box')
        await box.evaluate("e => e.scrollIntoView({ block: 'center', behavior: 'instant' })")
        await box.click()
        await r.snap(f"{prefix}{t}-confirmed")
        return True
    return False


async def walk_to_matches(r: Run) -> None:
    """Assets → Liabilities → Living expenses → Privacy → Final summary → Your matches, capturing each screen."""
    while (t := await r.title()) != LAST_SCREEN:
        if await answer_explicitly(r, t):
            pass
        elif t == "Privacy and consent":
            await r.snap(t)
            await r.blocked(t)
            await tick_privacy(r)
            await r.snap(f"{t}-ticked")
        elif t == "Final summary":
            await r.page.wait_for_timeout(1200)
            await r.snap(t)
            r.summary_text = await r.page.locator(".screen-area").inner_text()
        else:
            await r.snap(t)
        await r.cont()


async def matches(r: Run, check_card: bool = True) -> None:
    """Your matches: capture, open the top card's details, choose the top lender (submits)."""
    page = r.page
    await r.wait_for("[role=radiogroup] [role=radio]")
    await page.wait_for_timeout(800)
    await r.shot("your-matches", full=True)
    await r.snap("your-matches")
    cards = await page.locator("[role=radiogroup] [role=radio]").count()
    print(f"{r.name}: Your matches shows {cards} lender(s)")
    # "Why Anika picked this": the customer-safe note, documents and fees on the top card
    await page.locator(".lo-card").first.locator(".lo-more").click()
    await page.wait_for_timeout(400)
    await page.locator(".lo-card").first.scroll_into_view_if_needed()
    await r.shot("your-matches-top-card-details", full=True)
    await r.snap("your-matches-details-open")
    if check_card:
        detail = await page.locator(".lo-card").first.inner_text()
        for want in ("a week", "comparison", "Brokerage fee", "Documents you'll need", "Approval likelihood"):
            if want.lower() not in detail.lower():
                r.problems.append(f"top lender card is missing {want!r}")
    await page.locator(".lo-card").first.locator(".lo-more").click()
    await page.locator("[role=radiogroup] [role=radio]").first.click()
    await r.snap("your-matches-chosen")
    await page.get_by_role("button", name="Continue with").click()
    if (label := await r.wait_saved()) != "Saved":
        r.problems.append(f"after Your matches the save indicator shows {label!r}")


async def account_codes(r: Run, send: Any) -> dict[str, str]:
    """Run `send` (a click that sends codes) and return the codes: from the API's development answer
    (devCodes), or in the demo from the notice on screen (the demo shows them; nothing is sent)."""
    page = r.page
    if DEMO["on"]:
        await send()
        await r.wait_for(".ca-demo strong")
        email, mobile = [t.strip() for t in await page.locator(".ca-demo strong").all_inner_texts()]
        return {"email": email, "mobile": mobile}
    async with page.expect_response(lambda x: x.url.endswith("/account/codes") and x.request.method == "POST") as info:
        await send()
    res = await info.value
    if res.status != 202:
        raise AssertionError(f"POST /account/codes → {res.status} {await res.text()}")
    codes: dict[str, str] = (await res.json())["devCodes"]
    return codes


async def create_account(r: Run, email: str) -> None:
    """Create account (AM-1): confirm the email and mobile, the API sends a code to each, a wrong code is
    refused, the real codes verify the account → Upload documents."""
    page = r.page
    await r.wait_for("#ca-email")
    await r.snap("create-account")
    await page.locator("#ca-email").fill("")
    await r.page.locator(".ca-next").click()
    await page.wait_for_timeout(500)
    await r.snap("create-account-errors")
    await page.locator("#ca-email").fill(email)
    if not await page.locator("#ca-mobile").input_value():
        await page.locator("#ca-mobile").fill("0412 345 678")
    await r.snap("create-account-filled")
    codes = await account_codes(r, lambda: page.locator(".ca-next").click())
    await r.wait_for("#ca-email-code input")
    await page.wait_for_timeout(400)
    await r.snap("create-account-codes")
    wrong = "000000" if codes["mobile"] != "000000" else "111111"
    await page.locator("#ca-email-code input").first.fill(codes["email"])
    await page.locator("#ca-mobile-code input").first.fill(wrong)
    await page.locator(".ca-next").click()
    await r.wait_for(".ca-error")
    err = await page.locator(".ca-error").inner_text()
    if "doesn't match" not in err:
        r.problems.append(f"a wrong code wasn't refused: {err!r}")
    await r.snap("create-account-wrong-code")
    await page.locator("#ca-mobile-code input").first.fill(codes["mobile"])
    if len(await page.locator("#ca-email-code input").first.input_value()) == 0:
        await page.locator("#ca-email-code input").first.fill(codes["email"])
    await page.locator(".ca-next").click()
    await r.wait_for(".ca-done")
    await r.snap("create-account-done")
    await page.locator(".ca-next").click()
    await page.wait_for_timeout(600)
    if await r.title() != "Upload documents":
        raise AssertionError(f"could not open Upload documents (on {await r.title()!r})")


async def upload_documents(r: Run) -> None:
    """Upload documents (AM-2, AM-4, AM-5): a licence (not a payslip: stored, not read) and a payslip (read by
    Anika), each through uploading, checking and saved; the phone upload sheet."""
    page = r.page
    await page.wait_for_timeout(800)
    await r.snap("upload-documents")
    # Phone: a document opens the shared Sheet (portalled to <body>, never trapped)
    restore = page.viewport_size or {"width": 1440, "height": 900}
    await page.set_viewport_size({"width": 390, "height": 844})
    await page.wait_for_timeout(400)
    await page.locator('[data-doc="passport"]').click()
    await page.locator(".doc-sheet").wait_for(state="visible", timeout=5000)
    if not await page.locator('.doc-sheet [data-doc-panel="passport"] input[type=file]').count():
        r.problems.append("the phone upload sheet has no file input")
    await r.snap("upload-documents-sheet", full=False, widths=("phone",))
    await page.locator(".doc-sheet").get_by_role("button", name="Done").click()
    await page.wait_for_timeout(300)
    await page.set_viewport_size(restore)
    await page.wait_for_timeout(400)

    await page.locator('[data-doc="driver_front"]').click()
    panel = page.locator('[data-doc-panel="driver_front"]')
    await panel.locator("input[type=file]").first.set_input_files(str(SAMPLE))
    await panel.locator(".dup-progress--done").wait_for(state="visible", timeout=20000)
    if not await panel.locator(".dup-saved-list li").count():
        r.problems.append("the uploaded licence isn't listed as saved")
    status = await page.locator('[data-doc="driver_front"] .doc-status').inner_text()
    if "Uploaded" not in status:
        r.problems.append(f"the licence card says {status!r} after the upload")
    await r.snap("upload-documents-licence-saved")

    if not await page.locator('[data-doc="payslips"]').count():
        NOTES.append(f"{r.name}: Upload documents lists no payslip")
        return
    await page.locator('[data-doc="payslips"]').click()
    await r.snap("upload-documents-payslip-panel")
    await page.locator('[data-doc-panel="payslips"] input[type=file]').first.set_input_files(str(SAMPLE))
    await r.wait_for(".pe-slip .pe-badge", 30000)
    badge = (await page.locator(".pe-slip .pe-badge").first.inner_text()).strip()
    print(f"{r.name}: payslip upload → {badge!r}")
    if not badge.startswith("Details found"):
        r.problems.append(f"payslip not extracted: {badge!r}")
    await page.locator(".pe-results").scroll_into_view_if_needed()
    await page.wait_for_timeout(1500)
    await r.shot("payslip-extraction")
    await r.snap("upload-documents-payslip-extracted")
    gross = await page.locator(".pe-field", has=page.locator("dt", has_text=re.compile(r"^Pay before tax$"))).locator("dd").inner_text()
    if "$" not in gross:
        r.problems.append(f"no gross figure in the extraction: {gross!r}")


async def connect_bank(r: Run) -> None:
    """Connect your bank (AM-3, AM-9): one screen on the global bar. Continue with nothing chosen lists what's
    needed; choose a bank and consent; connect (simulated provider, labelled); Disconnect asks first."""
    page = r.page
    await r.wait_for('[data-req="banks"] .choice-card')
    if not await page.locator(".cb-simulated").count():
        r.problems.append("the simulated bank provider isn't labelled")
    await r.snap("connect-bank")
    await page.locator(".cb-connect").click()
    await page.wait_for_timeout(600)
    await r.snap("connect-bank-errors")
    await page.locator('[data-req="banks"] .choice-card').first.click()
    await page.locator('[data-req="bank-consent"] .check-item').click()
    await r.snap("connect-bank-chosen")
    await page.locator(".cb-connect").click()
    await r.wait_for(".cb-connected")
    await r.snap("connect-bank-connected")
    await page.locator(".cb-disconnect").click()
    await page.get_by_role("dialog").wait_for(state="visible", timeout=5000)
    await r.snap("connect-bank-disconnect-confirm", full=False)
    await page.get_by_role("dialog").get_by_role("button", name="Keep connected").click()
    await page.wait_for_timeout(300)
    if not await page.locator(".cb-connected").count():
        r.problems.append("Keep connected disconnected the bank")
    await page.locator(".cb-disconnect").click()
    await page.locator(".cb-confirm-disconnect").click()
    await r.wait_for('[data-req="banks"] .choice-card')
    await page.locator('[data-req="banks"] .choice-card').first.click()
    await page.locator('[data-req="bank-consent"] .check-item').click()
    await page.locator(".cb-connect").click()
    await r.wait_for(".cb-connected")


async def after_matching(r: Run, email: str) -> None:
    await create_account(r, email)
    await upload_documents(r)
    await r.cont()
    if await r.title() != "Connect your bank":
        raise AssertionError(f"expected Connect your bank, on {await r.title()!r}")
    await connect_bank(r)
    await r.cont()
    await r.wait_for(".vstat-page .vstat-row")
    await r.page.wait_for_function("() => !document.querySelector('.vstat-spin')", timeout=15000)
    heading = await r.page.locator(".vstat-heading").inner_text()
    if "complete" in heading.lower() or "Everything" in heading:
        r.problems.append(f"Verification status claims {heading!r} with documents outstanding")
    await r.snap("verification-status")
    await r.cont()
    await page_settle(r)
    if await r.title() != "Dashboard":
        raise AssertionError(f"expected Dashboard, on {await r.title()!r}")
    if "Welcome back" in await r.page.locator(".dash-head").inner_text():
        r.problems.append("the Dashboard says Welcome back on a first visit")
    await r.snap("dashboard")
    # An outstanding document is linked: it opens Upload documents on that document.
    todo = r.page.locator('.dash-todo[data-todo="medicare"] button')
    if not await todo.count():
        r.problems.append("the Dashboard doesn't link the outstanding Medicare card")
        return
    await todo.click()
    await r.page.wait_for_timeout(600)
    if await r.title() != "Upload documents" or not await r.page.locator('[data-doc="medicare"][aria-pressed="true"]').count():
        r.problems.append("the Dashboard's Upload link didn't open that document")
    for _ in range(3):  # Upload documents → Connect your bank → Verification status → Dashboard
        await r.cont()
    await page_settle(r)
    if "Welcome back" not in await r.page.locator(".dash-head").inner_text():
        r.problems.append("the Dashboard doesn't welcome a returning visit")


async def page_settle(r: Run, ms: int = 1200) -> None:
    await r.page.wait_for_timeout(ms)


async def open_customer(browser: Browser, web: str, api: str, out: str, name: str, capture: str | None) -> Run:
    page = await browser.new_page(viewport={"width": 1440, "height": 900})
    r = Run(page, api, out, name, capture)
    await page.goto(web)
    await r.wait_for(".topbar-title")
    return r


async def start_journey(r: Run, product: str, business: bool = False) -> None:
    """Personal or business → Eligibility → Product selection, capturing each (and their blocked states)."""
    page = r.page
    await page.wait_for_timeout(600)
    await r.snap("personal-or-business")
    if business:
        await page.get_by_text("For business use", exact=True).click()
    await r.cont()
    await r.snap("eligibility")
    await r.blocked("eligibility")
    await tick_eligibility(r)
    await r.snap("eligibility-ticked")
    await r.cont()
    await page.wait_for_timeout(600)
    await r.snap("product-selection")
    await page.get_by_text(product, exact=True).first.click()
    await r.snap("product-selection-chosen")
    await r.cont()


async def application_status(r: Run, api: str, staff_token: str) -> dict[str, Any] | None:
    app_id = await r.page.evaluate("() => JSON.parse(sessionStorage.getItem('ul.lumio.session.v1') || 'null')?.applicationId ?? null")
    if not app_id:
        r.problems.append(f"no application id in the {r.name} session")
        return None
    path = f"/v1/staff/applications/{app_id}"
    d: dict[str, Any] = await demo_get(r.page, staff_token, path) if DEMO["on"] else staff_get(api, staff_token, path)
    d["_id"] = app_id
    return d


async def customer(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    """(a) Personal car loan, every screen through to the Dashboard."""
    r = await open_customer(browser, web, api, out, "car", capture)
    page = r.page
    try:
        await start_journey(r, "Car loan")
        # Loan details: a used car from a dealer, 60 months. Anika Live (API estimates) updates while typing.
        await page.wait_for_timeout(800)
        await r.snap("loan-details")
        await r.blocked("loan-details")
        await page.get_by_text("Used", exact=True).first.click()
        await choose_purchase(r)
        await page.get_by_text("60 months", exact=True).first.click()
        await r.wait_for(".al-rail .al-lender")
        n = await page.locator(".al-rail .al-lender").count()
        print(f"car: Anika Live shows {n} potential lender(s) on Loan details")
        await page.wait_for_timeout(800)
        await r.shot("anika-live-loandetails")
        await r.snap("loan-details-filled")
        await anika_sheet(r, "loan-details")
        await r.cont()
        await page.wait_for_timeout(600)
        await r.snap("your-profile")
        await r.blocked("your-profile")
        await phone_menu(r, "your-profile")
        await fill_profile(r, "Jane", "Smith", middle="Mary")
        await r.shot("profile", full=True)
        await r.snap("your-profile-filled")
        await r.cont()
        await r.snap("income")
        await r.blocked("income")
        await fill_income(r, "115000")
        await page.wait_for_timeout(800)
        await r.shot("income-anika-live")
        await r.snap("income-filled")
        await anika_sheet(r, "income")
        await r.cont()
        await walk_to_matches(r)
        if "Jane Mary Smith" not in r.summary_text:
            r.problems.append("Final summary doesn't show the full name with the middle name (Jane Mary Smith)")
        await matches(r)
        await after_matching(r, "jane@example.com")
    except Exception as e:  # noqa: BLE001 — report and keep the screenshot
        await r.shot("failure", full=True)
        r.problems.append(f"customer flow: {e}")
    print(f"car: scanned {await r.check_estimates()} customer assessment responses for internal policy detail")
    if d := await application_status(r, api, staff_token):
        print(f"car: application {d['_id']} status={d['status']} stage={d['workflow']['stage']} documents={len(d['documents'])}")
        if d["status"] != "submitted":
            r.problems.append(f"customer application status {d['status']!r}")
        if not any((x.get("extraction") or {}).get("status") == "extracted" for x in d["documents"]):
            r.problems.append("no extracted payslip stored on the application")
        if not any(x["kind"] == "licence" and x["extraction"] is None for x in d["documents"]):
            r.problems.append("the uploaded licence isn't stored on the application (or was sent to Anika)")
    await r.page.close()
    return r.finish()


async def couple(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    """(b) Personal loan for a de facto couple whose partner's income helps with living expenses."""
    r = await open_customer(browser, web, api, out, "couple", capture)
    page = r.page
    try:
        await start_journey(r, "Personal loan")
        await page.wait_for_timeout(800)
        await r.snap("loan-details")
        await r.blocked("loan-details")
        await fill_personal_loan(r)
        await r.snap("loan-details-filled")
        await r.cont()
        await fill_profile(r, "Priya", "Nair")
        await page.locator(".cc-title", has_text=re.compile(r"^De facto$")).first.click()
        await page.wait_for_timeout(500)
        partner = page.locator('[data-req="partner"]')
        await partner.get_by_text("Yes, we share costs", exact=True).click()
        await page.wait_for_timeout(400)
        await r.snap("your-profile-partner")
        await r.blocked("your-profile-partner")
        await page.locator("#pt-first").fill("Arjun")
        await page.locator("#pt-last").fill("Nair")
        await page.locator("#pt-mobile").fill("0423 456 789")
        await page.locator("#pt-email").fill("arjun@example.com")
        await page.locator("#pt-income").fill("68000")
        await page.locator("#pt-freq").select_option("annually")
        await r.snap("your-profile-partner-filled")
        await r.cont()
        await fill_income(r, "92000")
        await page.wait_for_timeout(800)
        await r.snap("income-filled")
        await r.cont()
        await walk_to_matches(r)
        await matches(r, check_card=False)
        await create_account(r, "priya@example.com")
        await page.wait_for_timeout(800)
        await r.snap("upload-documents-with-partner")
        text = await page.locator(".doc-main-grid").inner_text()
        if "partner" not in text.lower():
            r.problems.append("Upload documents doesn't ask for the partner's payslips")
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"couple flow: {e}")
    print(f"couple: scanned {await r.check_estimates()} customer assessment responses for internal policy detail")
    await r.page.close()
    return r.finish()


async def fill_personal_loan(r: Run) -> None:
    """Loan details for a personal loan: purpose (Furnishing), $15,000 over 36 months, unsecured."""
    p = r.page
    await p.get_by_text("Furnishing", exact=True).first.click()
    amount = p.locator(".range-field-input").first
    await amount.click()
    await amount.fill("15000")
    await amount.press("Enter")
    await p.get_by_text("36 months", exact=True).first.click()
    unsecured = p.get_by_text("Unsecured", exact=True)
    if await unsecured.count():
        await unsecured.first.click()
    await p.wait_for_timeout(1000)


async def portal_flow(
    browser: Browser, web: str, api: str, out: str, name: str, invite: dict[str, Any], capture: str | None, main_page: Page | None = None
) -> list[str]:
    """Open a director's / joint applicant's private portal (dev token + code) and complete it.
    Demo: in the main applicant's tab (the "Open their page" link), then back to the journey."""
    same_tab = DEMO["on"] and main_page is not None
    ctx = None if same_tab else await browser.new_context(viewport={"width": 1440, "height": 900})
    page = main_page if same_tab and main_page is not None else await ctx.new_page()
    r = Run(page, api, out, name, capture)
    try:
        token, code = invite.get("devPartyToken"), invite.get("devCode")
        if not token or not code:
            raise AssertionError(f"invite response has no dev token / code: {sorted(invite)}")
        if same_tab:
            await page.evaluate("t => { window.location.hash = `#party-${t}` }", token)
        else:
            await page.goto(f"{web.rstrip('/')}/#party-{token}")
        await page.locator(".dp-gate-card input").wait_for(timeout=15000)
        await r.snap("portal-code")
        # Never a disabled button (DS-10): an empty code says what's missing
        await page.locator(".dp-gate-card button[type=submit]").click()
        await page.locator(".dp-gate-card .error-msg").wait_for(timeout=5000)
        await r.snap("portal-code-empty")
        await page.locator(".dp-code").fill("000000")
        await page.locator(".dp-gate-card button[type=submit]").click()
        await page.locator(".dp-gate-card .error-msg", has_text="match").wait_for(timeout=10000)
        await r.snap("portal-code-wrong")
        r.api_failures = [f for f in r.api_failures if not f.endswith("/v1/portal/verify → 401")]  # the wrong code, on purpose
        # "Not you?" and "Send me a new code" (PO-3); the old code stops working
        await page.get_by_role("button", name=re.compile(r"^Not ")).click()
        await page.locator("#dp-not-you").wait_for(timeout=5000)
        if DEMO["on"]:
            await page.get_by_role("button", name="Send me a new code").click()
            await page.locator(".dp-note").wait_for(timeout=10000)
            m = re.search(r"the code is (\d{6})", await page.locator(".dp-note").inner_text())
            code = m.group(1) if m else code
        else:
            async with page.expect_response(lambda q: q.url.endswith("/v1/portal/code")) as resp:
                await page.get_by_role("button", name="Send me a new code").click()
            code = (await (await resp.value).json()).get("devCode") or code
            await page.locator(".dp-note").wait_for(timeout=10000)
        await r.snap("portal-code-new")
        await page.locator(".dp-code").fill(str(code))
        await page.locator(".dp-gate-card button[type=submit]").click()
        await r.wait_for(".topbar-title")
        await page.wait_for_timeout(800)
        await r.snap("portal-profile")
        if await page.locator(".btn-row-float .btn-nav-back").is_visible():
            r.problems.append("Back is shown on the portal's first step (nowhere to go)")
        if invite.get("_email") and await page.locator("input[type=email]").first.input_value() != invite["_email"]:
            r.problems.append("the invite's email address isn't pre-filled in the portal")
        await r.blocked("portal-profile")
        await phone_menu(r, "portal-profile")
        first = await page.get_by_placeholder("First name").input_value() if await page.get_by_placeholder("First name").count() else ""
        await fill_profile(r, first or "Alex", "Person", names=not first)
        await r.snap("portal-profile-filled")
        await r.cont(expect_saved=False)  # the portal saves in the background (no save indicator)
        await r.snap("portal-income")
        await fill_income(r, "88000")
        await page.wait_for_timeout(600)
        await r.snap("portal-income-filled")
        await r.cont(expect_saved=False)
        for _ in range(12):
            if await page.locator(".dp-done-page").count():
                break
            t = await r.title()
            if await answer_explicitly(r, t, "portal-"):
                pass
            elif t == "Privacy and consent":
                await r.snap(f"portal-{t}")
                await tick_privacy(r)
            else:
                await r.snap(f"portal-{t}")
            t0 = time.monotonic()
            await r.page.locator("button.btn-primary:visible").last.click()
            await page.wait_for_timeout(1500)
            r.timings.append((t, time.monotonic() - t0))
        await page.locator(".dp-done-page").wait_for(timeout=10000)
        await r.snap("portal-done")
        # Their own documents (PO-4)
        await page.locator("#dp-doc-driver_front").set_input_files(str(SAMPLE))
        await page.locator(".dp-doc.done").first.wait_for(timeout=20000)
        await page.wait_for_timeout(400)
        await r.snap("portal-documents")
        print(f"{name}: portal completed")
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"{name} portal: {e}")
    if same_tab:
        TAPS[id(page)].remove(r)
        await page.evaluate("() => history.back()")
        await page.locator(".topbar-title").wait_for(timeout=15000)
        await page.wait_for_timeout(800)
    elif ctx is not None:
        await ctx.close()
    return r.finish()


async def joint(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    """(c) Caravan (asset) loan with a joint applicant: send the joint link, then complete the joint applicant's portal."""
    r = await open_customer(browser, web, api, out, "joint", capture)
    page = r.page
    portal_problems: list[str] = []
    try:
        await start_journey(r, "Caravan or camper")
        await page.wait_for_timeout(800)
        await r.snap("loan-details")
        await page.get_by_text("Used", exact=True).first.click()
        await choose_purchase(r)
        await page.get_by_text("60 months", exact=True).first.click()
        await page.wait_for_timeout(800)
        await r.snap("loan-details-filled")
        await r.cont()
        await fill_profile(r, "Sam", "Taylor")
        await page.locator(".cc-title", has_text=re.compile(r"^Married$")).first.click()
        await page.wait_for_timeout(500)
        await page.locator('[data-req="joint"] .jt-header').click()
        await page.wait_for_timeout(500)
        await r.snap("your-profile-joint")
        await page.locator("#jt-name").fill("Chris Taylor")
        await page.locator("#jt-mobile").fill("0423 456 789")
        await page.locator("#jt-email").fill("chris@example.com")
        await page.locator('[data-req="joint"] .jt-confirm input').check()
        await r.snap("your-profile-joint-filled")
        await page.locator(".jt-cta").click()
        await page.locator(".jt-status").wait_for(timeout=15000)
        await page.wait_for_timeout(600)
        await r.snap("your-profile-joint-sent")
        invite = {**await r.last_invite(), "_email": "chris@example.com"}
        await r.cont()
        await fill_income(r, "105000")
        await page.wait_for_timeout(600)
        await r.snap("income-filled")
        await r.cont()
        portal_problems = await portal_flow(browser, web, api, out, "joint-portal", invite, capture, page)
        await walk_to_matches(r)
        await matches(r, check_card=False)
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"joint flow: {e}")
    print(f"joint: scanned {await r.check_estimates()} customer assessment responses for internal policy detail")
    if d := await application_status(r, api, staff_token):
        parties = [(p["kind"], p["status"]) for p in d["parties"]]
        print(f"joint: application {d['_id']} parties={parties}")
        if ("joint", "completed") not in parties:
            r.problems.append(f"joint applicant hasn't completed: {parties}")
    await r.page.close()
    return r.finish() + [f"[joint-portal] {x}" for x in portal_problems]


async def business(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    """(d) Business vehicle: business details (manual), directors (invite one), financials, assets and debts,
    the applicant director's personal steps through Your matches and beyond, and the other director's portal."""
    r = await open_customer(browser, web, api, out, "business", capture)
    page = r.page
    portal_problems: list[str] = []
    try:
        await start_journey(r, "Business vehicle", business=True)
        await page.wait_for_timeout(800)
        await r.snap("loan-details")
        await choose_purchase(r)
        await page.get_by_text("60 months", exact=True).first.click()
        await r.wait_for(".al-rail")
        await page.wait_for_timeout(800)
        await r.snap("loan-details-filled")
        await r.cont()
        # Business details entered MANUALLY (ABN not in the register / ABR unavailable).
        await page.wait_for_timeout(500)
        await r.snap("business-details")
        await r.blocked("business-details")
        await page.locator("#abn").fill("51824753556")
        await page.get_by_role("button", name="Look up", exact=True).click()
        await page.locator(".bz-error").wait_for(timeout=15000)  # not in the (demo) register
        await r.snap("business-details-not-found")
        await page.get_by_role("button", name="Enter your business details yourself").click()
        await page.locator("#abn").fill("51 824 753 557")  # the same ABN field; checksum fails → inline error
        await page.locator("#abn-err").wait_for(timeout=5000)
        await r.snap("business-details-abn-error")
        await page.locator("#abn").fill("51 824 753 556")
        await page.locator("#manual-entity").fill("Coastline Couriers Pty Ltd")
        await page.locator('[data-req="structure"]').get_by_text("Company", exact=True).first.click()
        await page.wait_for_timeout(400)
        await r.blocked("business-details-address")  # address and industry are required (BZ-2)
        await page.locator("#bizaddr").fill("8 Harbour Road")
        await page.locator("#bizstate").select_option("QLD")
        await page.locator("#bizpc").fill("4008")
        await page.locator("#industry").select_option("I")
        await page.wait_for_timeout(600)
        await r.shot("business-manual-entry", full=True)
        await r.snap("business-details-manual")
        await r.cont()
        await page.wait_for_timeout(500)
        await r.snap("directors")
        await r.blocked("directors")
        add = page.locator(".dr-add")
        for _ in range(2):  # the applicant + one more director
            if await page.locator(".dr-card, .dr-person").count() >= 2:
                break
            await add.first.click()
            await page.wait_for_timeout(300)
        await r.shot("directors-before", full=True)
        people = page.locator(".dr-card, .dr-person")
        me = people.nth(0)
        if not await me.locator(".dr-f-name input").input_value():
            await me.locator(".dr-f-name input").fill("Dana Walker")
        await r.snap("directors-two")
        other = people.nth(await people.count() - 1)
        await other.get_by_role("button", name="Send secure link").click()  # nothing filled in yet: inline errors
        await other.locator(".error-msg, .phone-input-error").first.wait_for(timeout=5000)
        await r.blocked("directors-incomplete")
        await other.locator(".dr-f-name input").fill("Michael Chen")
        await me.locator("input[id^=dr-share-]").fill("60")
        await other.locator("input[id^=dr-share-]").fill("30")
        await page.locator(".dr-share-total.bad").wait_for(timeout=5000)
        await r.snap("directors-shares-not-100")
        await other.locator("input[id^=dr-share-]").fill("40")
        await other.locator("input[type=email]").fill("michael@harbourline.example")
        await other.locator("input[inputmode=tel], input[type=tel]").first.fill("0423456789")
        await other.get_by_role("button", name="Send secure link").click()
        await page.get_by_text("Link sent to", exact=False).first.wait_for(timeout=15000)
        await page.wait_for_timeout(1000)
        await r.shot("director-invited", full=True)
        await r.shot("anika-live-business")
        await r.snap("directors-invited")
        invite = {**await r.last_invite(), "_email": "michael@harbourline.example"}
        await r.cont()
        await page.wait_for_timeout(600)
        await r.snap("business-financials")
        await page.locator(".fld", has_text="Financial year ending").locator(".chip, button").first.click()
        await page.locator("#turnover").fill("640000")
        await page.locator("#np").fill("120000")
        await page.locator("#dep").fill("15000")
        await page.locator("#int").fill("6000")
        await page.locator("#yrs").fill("6")
        # The empty Directors probe above saves a screen the API rejects (422): the client lets an empty list through.
        if any("/journey → 422" in f for f in r.api_failures):
            NOTES.append("business: Continue with no directors passes the browser check but the API rejects the save (422)")
            r.api_failures = [f for f in r.api_failures if "/journey → 422" not in f]
        await page.get_by_text("Yes", exact=True).first.click()
        await page.wait_for_timeout(1200)
        await r.snap("business-financials-filled")
        await anika_sheet(r, "business-financials")
        await r.cont()
        await page.wait_for_timeout(500)
        await r.snap("business-assets-and-debts")
        await page.locator(".bal-add").first.click()
        await page.locator("input[id^=bal-a-value-]").first.fill("25000")
        await page.locator(".bal-add").nth(1).click()
        await page.locator("input[id^=bal-l-lender-]").first.fill("Westpac")
        await page.locator("input[id^=bal-l-amount-]").first.fill("18000")
        await page.locator("input[id^=bal-l-monthly-]").first.fill("650")
        await page.wait_for_timeout(1000)
        await r.snap("business-assets-and-debts-filled")
        await r.cont()
        # The applicant director's own steps
        await page.wait_for_timeout(500)
        await r.snap("your-profile")
        first = await page.get_by_placeholder("First name").input_value()
        await fill_profile(r, first or "Dana", "Walker", names=not first, middle="Lee")
        await r.snap("your-profile-filled")
        await r.cont()
        await fill_income(r, "98000")
        await page.wait_for_timeout(600)
        await r.snap("income-filled")
        await r.cont()
        portal_problems = await portal_flow(browser, web, api, out, "director-portal", invite, capture, page)
        await walk_to_matches(r)
        await matches(r, check_card=False)
        await after_matching(r, "dana@example.com")
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"business flow: {e}")
    print(f"business: scanned {await r.check_estimates()} customer assessment responses for internal policy detail")
    if d := await application_status(r, api, staff_token):
        parties = [(p["kind"], p["status"]) for p in d["parties"]]
        print(f"business: application {d['_id']} parties={parties}")
        if not any(k == "director" for k, _ in parties):
            r.problems.append("no invited director on the application")
        biz = ((d.get("assessment") or {}).get("business") or {}).get("profile") or {}
        print(f"business: entity={biz.get('entityName')!r} lookupSource={biz.get('lookupSource')!r} abnMonths={biz.get('abnMonths')}")
        if biz.get("lookupSource") != "unverified" or biz.get("abnMonths") is not None:
            r.problems.append(f"manual ABN should be unverified on the server, got {biz.get('lookupSource')!r}")
    await r.page.close()
    return r.finish() + [f"[director-portal] {x}" for x in portal_problems]


async def staff(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    page = await browser.new_page(viewport={"width": 1500, "height": 1000})
    r = Run(page, api, out, "staff")
    await page.goto(web)
    await r.wait_for(".topbar-title")
    try:
        if not await page.locator(".ac").count():
            await page.locator(".ac-toggle").click()
        # Sign in to the console (the token is kept for this tab only). Wait until the console has rendered
        # either the sign-in field or the demo customers, so a slow first render can't skip the sign-in.
        await page.locator('input[placeholder="Staff token"], .ac-demo-btn').first.wait_for(state="visible", timeout=20000)
        if await page.get_by_placeholder("Staff token").count():
            await r.shot("console-sign-in")
            await page.get_by_placeholder("Staff token").fill(staff_token)
            await page.get_by_role("button", name="Sign in").click()
        await page.get_by_role("button", name="Verified — shortlisted").click()
        await r.wait_for(".ac-summary")
        await page.wait_for_timeout(1500)
        await r.shot("console-demo")

        await page.locator(".nav-list").get_by_text(FIRST_SCREEN, exact=True).click()
        await page.wait_for_timeout(400)
        visited: list[str] = []
        while (name := await r.title()) != LAST_SCREEN and len(visited) < 30:
            visited.append(name)
            if name == "Privacy and consent":
                await tick_privacy(r)
            if name == "Eligibility check":
                await tick_eligibility(r)
            await r.cont()
        print("staff: screens:", " → ".join(visited + [LAST_SCREEN]))
        await r.wait_for("[role=radiogroup] [role=radio]")
        await page.locator("[role=radiogroup] [role=radio]").first.click()
        await page.get_by_role("button", name="Continue with").click()
        if (label := await r.wait_saved()) != "Saved":
            r.problems.append(f"after Your matches the save indicator shows {label!r}")
        await page.wait_for_timeout(1500)

        tabs = page.locator(".ac-tabs")
        for tab, check in (("Inputs", None), ("Serviceability", "surplus"), ("Lender matrix", "Decision"),
                           ("Pricing", "Risk scorecard"), ("Decision", "Decision log"), ("Aion record", "Submitted")):  # fmt: skip
            await tabs.get_by_text(tab, exact=True).click()
            await page.wait_for_timeout(1200 if tab == "Aion record" else 400)
            await r.shot(f"console-{tab.lower().replace(' ', '-')}")
            text = await page.locator(".ac .ac-body").inner_text()
            if check and check.lower() not in text.lower():
                r.problems.append(f"console {tab} tab doesn't show {check!r}")
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"staff flow: {e}")

    app_id = await page.evaluate("() => JSON.parse(sessionStorage.getItem('ul.lumio.session.v1') || 'null')?.applicationId ?? null")
    detail = await demo_get(page, staff_token, f"/v1/staff/applications/{app_id}") if DEMO["on"] and app_id else None
    await page.close()
    if not app_id:
        return r.finish() + ["no application id in the staff session"]
    detail = detail or staff_get(api, staff_token, f"/v1/staff/applications/{app_id}")
    sections = {s["key"]: s for s in detail["sections"]}
    print(f"staff: application {app_id}: status={detail['status']} stage={detail['workflow']['stage']}")
    print("staff: sections:", ", ".join(f"{k} v{s['version']}" for k, s in sorted(sections.items())))
    if detail["status"] != "submitted":
        r.problems.append(f"status is {detail['status']!r}, expected 'submitted'")
    if detail["workflow"]["stage"] != "new":
        r.problems.append(f"stage is {detail['workflow']['stage']!r}, expected 'new'")
    for key in ("application", "loan", "applicant.personal", "applicant.income", "consents"):
        s = sections.get(key)
        if s is None or s["status"] != "saved" or s["version"] < 1:
            r.problems.append(f"section {key} not saved")
    if not any(d["kind"] == "submit" for d in detail["decisions"]):
        r.problems.append("no submit decision record")
    return r.finish()


async def both_widths(r: Run, label: str, element: str | None = None) -> None:
    """Screenshot at desktop 1440 and phone 390 (the whole page, or one element), then back to desktop."""
    p = r.page
    for tag, size in (("desktop", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})):
        await p.set_viewport_size(size)
        await p.wait_for_timeout(500)
        path = os.path.join(r.out, f"{r.name}-{label}-{tag}.png")
        if element:
            await p.locator(element).first.screenshot(path=path)
        else:
            await p.screenshot(path=path, full_page=True)
    await p.set_viewport_size({"width": 1440, "height": 900})
    await p.wait_for_timeout(300)


async def underage(browser: Browser, web: str, api: str, staff_token: str, out: str, capture: str | None = None) -> list[str]:
    """Applicants must be 18 or older: Eligibility and Your profile show Anika's suggestions and block Continue."""
    r = await open_customer(browser, web, api, out, "underage", capture)
    page = r.page
    help_ = page.locator(".under-age-help")
    try:
        await page.wait_for_timeout(600)
        await r.cont()
        # (a) Eligibility: everything ticked except "I'm 18 or older"
        cards = page.locator(".elig-card")
        for i in range(await cards.count()):
            card = cards.nth(i)
            if await card.get_attribute("data-req") != "elig-age" and not await card.locator("input[type=checkbox]").is_checked():
                await card.locator(".elig-card-main").click()
        await help_.wait_for(timeout=5000)
        await page.locator("button.btn-primary:visible").last.click()
        await page.wait_for_timeout(700)
        if await r.title() != "Eligibility check":
            r.problems.append(f"Eligibility let someone continue without I'm 18 or older (now on {await r.title()!r})")
        text = await help_.inner_text()
        for want in ("1800 007 007", "moneysmart.gov.au", "parent or guardian", "Start saving now"):
            if want not in text:
                r.problems.append(f"Eligibility under 18 panel is missing {want!r}")
        await both_widths(r, "eligibility-under-18")
        await both_widths(r, "eligibility-under-18-panel", ".under-age-help")
        await page.locator('[data-req="elig-age"] .elig-card-main').click()
        if await help_.count():
            r.problems.append("the under 18 panel stays after ticking I'm 18 or older")
        await r.cont()
        await page.get_by_text("Car loan", exact=True).first.click()
        await r.cont()
        await page.get_by_text("Used", exact=True).first.click()
        await choose_purchase(r)
        await page.get_by_text("60 months", exact=True).first.click()
        await page.wait_for_timeout(600)
        await r.cont()
        # (b) Your profile: an adult first (the layout screenshots), then a date of birth under 18
        await fill_profile(r, "Jordan", "Lee", middle="Alex")
        await page.locator(".emp-type-grid").get_by_text("Casual", exact=True).click()
        await page.locator('[data-req="employer-casual"] input').first.fill("Corner Cafe")
        await page.locator("#employer-phone-casual").fill("0731234568")
        await page.wait_for_timeout(500)
        await both_widths(r, "profile")
        await page.evaluate("() => window.scrollTo(0, 0)")
        await both_widths(r, "profile-personal", ".card")
        await page.locator("#dob-day").fill("03")
        await page.locator("#dob-month").fill("05")
        await page.locator("#dob-year").fill("2012")
        await help_.wait_for(timeout=5000)
        text = await help_.inner_text()
        if "3 May 2030" not in text:
            r.problems.append("Your profile under 18 panel doesn't show the date they turn 18 (3 May 2030)")
        await page.locator("button.btn-primary:visible").last.click()
        await page.wait_for_timeout(800)
        if await r.title() != "Your profile":
            r.problems.append(f"Your profile let someone under 18 continue (now on {await r.title()!r})")
        missing = await page.locator(".btn-row-float").inner_text() if await page.locator(".btn-row-float").count() else ""
        dob_msg = await page.locator('[data-req="dob"]').inner_text()
        if "You need to be 18 or older to apply" not in missing + dob_msg:
            r.problems.append("blocked Continue doesn't say You need to be 18 or older to apply")
        await page.locator('[data-req="dob"]').evaluate("e => e.scrollIntoView({ block: 'start', behavior: 'instant' })")
        await both_widths(r, "profile-under-18-panel", ".under-age-help")
        await page.screenshot(path=os.path.join(r.out, "underage-profile-under-18-blocked-desktop.png"))
        print("underage: Eligibility and Your profile block under 18 with Anika's suggestions")
    except Exception as e:  # noqa: BLE001
        await r.shot("failure", full=True)
        r.problems.append(f"underage flow: {e}")
    await r.page.close()
    return r.finish()


SCENARIOS = {"customer": customer, "couple": couple, "joint": joint, "business": business, "underage": underage, "staff": staff}


async def run(args: argparse.Namespace, out: str) -> list[str]:
    problems: list[str] = []
    async with async_playwright() as p:
        launched = await p.chromium.launch()
        browser: Any = OfflineBrowser(launched, args.demo) if args.demo else launched
        for name in args.only or list(SCENARIOS):
            web = args.staff_web if name == "staff" else args.web
            found = await SCENARIOS[name](browser, web, args.api.rstrip("/"), args.staff_token, out, args.capture)
            print(f"{name}: {'OK' if not found else 'FAILED'}")
            problems += [f"[{name}] {x}" for x in found]
        await browser.close()
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--web", default=os.environ.get("E2E_WEB", "http://localhost:5182/"), help="customer build")
    ap.add_argument("--staff-web", default=os.environ.get("E2E_STAFF_WEB", "http://localhost:5181/"), help="staff build")
    ap.add_argument("--api", default=os.environ.get("E2E_API", "http://localhost:8000"))
    ap.add_argument("--staff-token", default=os.environ.get("E2E_STAFF_TOKEN", "dev-staff-token"))
    ap.add_argument("--only", action="append", choices=list(SCENARIOS))
    ap.add_argument("--demo", metavar="URL", help="drive the in-browser demo build served at URL (no API); blocks every other host")
    ap.add_argument("--capture", metavar="DIR", help="save desktop (1440×900) and phone (390×844) screenshots of every screen and key "
                    "state as <flow>-<NN>-<screen>-<desktop|phone>.png, and run axe (wcag2a/2aa/21aa) on each (axe.json)")
    args = ap.parse_args()
    if args.demo:
        args.web = args.staff_web = args.demo
        args.api, args.staff_token = DEMO_API, DEMO_STAFF_TOKEN
        DEMO.update(on=True, origin=args.demo)
    if args.capture:
        os.makedirs(args.capture, exist_ok=True)
        if not AXE_JS.exists():
            print(f"note: {AXE_JS} not found (npm i -D axe-core); capturing without the accessibility scan")
    out = os.environ.get("E2E_OUT") or tempfile.mkdtemp(prefix="lumio-e2e-")
    os.makedirs(out, exist_ok=True)
    problems = asyncio.run(run(args, out))
    print(f"screenshots: {out}")
    if args.capture:
        with open(os.path.join(args.capture, "axe.json"), "w") as f:
            json.dump(AXE_RESULTS, f, indent=1)
        with open(os.path.join(args.capture, "console.log"), "w") as f:
            f.write("\n".join(CONSOLE_LOG + ["", "notes:"] + NOTES))
        with open(os.path.join(args.capture, "timings.tsv"), "w") as f:
            f.write("\n".join(f"{flow}\t{screen}\t{secs:.2f}" for flow, screen, secs in TIMINGS))
        print(f"capture: {args.capture} ({len(AXE_RESULTS)} states, axe.json, console.log, timings.tsv)")
    if problems:
        print("FAILED:\n  " + "\n  ".join(problems))
        return 1
    print("OK — estimates from the API, payslip extracted, joint applicant and director portals completed, staff console + submission verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
