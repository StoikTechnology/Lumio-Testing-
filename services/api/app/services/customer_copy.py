"""
Customer wording for the customer view (app/services/customer_view.py).

The engines (app/engine) write for the credit team: shorthand, internal terms ("scenario",
"Tier B", "YTD", "serviceability"), dashes and arrows. Their output is frozen in the parity
fixtures, so it is never edited there. Instead, every string the customer view emits is rebuilt
here from the engine's structured fields (numbers, ids, codes and statuses). Where the engine only
gives a known, fixed phrase, it is mapped to customer copy; anything unrecognised falls back to a
safe, generic sentence rather than passing staff text through.

House style (docs/CONTENT_STYLE.md): Australian English, plain words, sentence case, "Lumio
Finance", "we" and "you", no dashes or hyphens (ranges use "to"), estimates never promise approval.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from app.engine.benchmarks import COMPARISON_BENCHMARK
from app.engine.finance import aud, num
from app.engine.js import to_fixed
from app.engine.reference import BUSINESS_PURPOSES, INCOME_TYPES, PURPOSES, product_by_id

# ── small helpers ───────────────────────────────────────────────────────────


def money(n: Any) -> str:
    """$12,345 for a non-negative amount (never the engine's minus sign)."""
    return aud(abs(num(n)))


def pct(n: Any, dp: int = 2) -> str:
    return f"{to_fixed(num(n), dp)}%"


def plural(n: Any, one: str, many: str | None = None) -> str:
    """'1 lender', '3 lenders'."""
    k = int(num(n))
    return f"{k} {one if k == 1 else (many or one + 's')}"


def join_and(items: Iterable[str]) -> str:
    """'A', 'A and B', 'A, B and C'."""
    xs = [x for x in items if x]
    if len(xs) <= 1:
        return "".join(xs)
    return f"{', '.join(xs[:-1])} and {xs[-1]}"


def sentence_start(s: str) -> str:
    return s[:1].upper() + s[1:] if s else s


def no_dash_range(s: Any) -> Any:
    """'$250k–$1m' → '$250k to $1m' (option bands the customer picked)."""
    return re.sub(r"\s*[‐‑‒–—―]\s*", " to ", s) if isinstance(s, str) else s


# ── the customer's own answers: display labels from ids ─────────────────────
# Reference-data titles come from contracts/reference-data (the same files the web shows), looked
# up by id so they always match what the customer picked, even on an assessment cached earlier.


def product_label(loan: dict[str, Any]) -> Any:
    pid = loan.get("product")
    return product_by_id(pid)["title"] if pid else loan.get("productLabel")


def purpose_label(loan: dict[str, Any]) -> Any:
    pid, purpose = loan.get("product"), loan.get("purpose")
    if purpose is None:
        return None
    if pid == "bizunsecured":
        found = next((p for p in BUSINESS_PURPOSES if p.get("id") == purpose), None)
        return found["title"] if found else "Business purpose"
    if purpose == "asset":
        noun = product_by_id(pid).get("noun")
        return "Buying equipment" if noun == "equipment" else f"Buying a {noun}" if noun else "Buying an asset"
    found = next((p for p in PURPOSES if p.get("id") == purpose), None)
    return found["title"] if found else loan.get("purposeLabel")


def income_label(entry: dict[str, Any]) -> Any:
    found = next((t for t in INCOME_TYPES if t.get("id") == entry.get("type")), None)
    return found["label"] if found else entry.get("label")


_LIVING = {
    "mortgage": "Own home with a mortgage",
    "owner": "Own home outright",
    "rent---agent": "Renting through an agent",
    "rent---private": "Renting privately",
    "family": "Living with family",
    "parents": "Living with parents",
    "boarding": "Boarding",
}


def living_label(status: Any, fallback: Any) -> Any:
    return _LIVING.get(status, fallback) if isinstance(status, str) else fallback


_LIABILITY = {
    "homeloan": ("Home loan", "home loan", "home loans"),
    "creditcard": ("Credit card", "credit card", "credit cards"),
    "personalloan": ("Personal loan", "personal loan", "personal loans"),
    "carloan": ("Car loan", "car loan", "car loans"),
    "vehicle": ("Vehicle loan", "vehicle loan", "vehicle loans"),
    "bnpl": ("Buy now pay later", "buy now pay later balance", "buy now pay later balances"),
    "other": ("Other debt", "other debt", "other debts"),
}


def liability_label(typ: Any) -> str:
    return _LIABILITY.get(typ, ("Other debt",))[0] if isinstance(typ, str) else "Other debt"


def liability_lender(lender: Any) -> Any:
    """The lender the customer typed, or nothing (never the engine's '—' placeholder)."""
    return None if not isinstance(lender, str) or not lender.strip(" —–-") else lender


def _debt_phrase(liabilities: list[dict[str, Any]]) -> str:
    """'your credit card and 2 personal loans'."""
    counts: dict[str, int] = {}
    for li in liabilities:
        counts[li.get("type")] = counts.get(li.get("type"), 0) + 1
    parts = []
    for typ, n in counts.items():
        _, one, many = _LIABILITY.get(typ, _LIABILITY["other"])
        parts.append(one if n == 1 else f"{n} {many}")
    return f"your {join_and(parts)}" if parts else "your other debts"


_EMPLOYMENT = {"full-time": "full time", "part-time": "part time", "self-employed": "self employed", "permanent": "permanent",
               "not-employed": "not working", "casual": "casual", "contract": "contract"}  # fmt: skip


def employment_words(basis: Any) -> str:
    if not isinstance(basis, str) or not basis:
        return "not shown"
    return _EMPLOYMENT.get(basis.lower(), basis.lower().replace("-", " "))


# ── lender products ─────────────────────────────────────────────────────────
_ASSET_LOAN = {"car": "Car loan", "caravan": "Caravan loan", "motorhome": "Motorhome loan", "motorbike": "Motorcycle loan"}


def product_name(engine_product: Any, loan: dict[str, Any]) -> str:
    """A plain product name for a lender's product ('Commercial loan / motor / TierB scenario' →
    'Business vehicle loan'). Built from the customer's loan type plus the few product words that
    matter to them (secured or unsecured, lease); tiers, grades and scenarios are dropped."""
    p = engine_product.lower() if isinstance(engine_product, str) else ""
    pid = loan.get("product")
    if "finance lease" in p:
        return "Finance lease"
    if pid == "bizvehicle":
        return "Business vehicle loan"
    if pid == "equipment":
        return "Equipment loan"
    if pid == "bizunsecured":
        return "Unsecured business loan"
    if "unsecured personal" in p:
        return "Unsecured personal loan"
    if "secured personal" in p:
        return "Secured personal loan"
    if pid in _ASSET_LOAN:
        return _ASSET_LOAN[pid]
    if loan.get("isBusiness"):
        return "Business loan"
    return "Personal loan"


def rate_range(band: Any) -> str | None:
    """A lender's published rate range: '5.95% to 26.95% p.a.' (or one rate)."""
    if not isinstance(band, list | tuple) or len(band) != 2:
        return None
    lo, hi = num(band[0]), num(band[1])
    return f"{pct(lo)} p.a." if lo == hi else f"{pct(lo)} to {pct(hi)} p.a."


def comparison_basis(loan: dict[str, Any]) -> str:
    bench = COMPARISON_BENCHMARK["car" if loan.get("isAsset") else "personal"]
    years = num(bench["months"]) / 12
    term = plural(int(years), "year") if years == int(years) else f"{bench['months']} months"
    return (f"Based on a {money(bench['amount'])} loan over {term} at the estimated interest rate, "
            f"including this lender's known fees")  # fmt: skip


EXTRA_REPAYMENTS = "Check with the lender"
FEE_UNKNOWN = "Ask the lender"

# Early exit fees, as supplied in each lender's guide (exact text) → customer wording. The card turns
# green when the value contains "$0", so a nil fee is written "$0".
_EXIT_FEE = {
    "Nil": "$0",
    "$0": "$0",
    "$0 early termination per supplied guide": "$0",
    "$0 early full payout / additional repayment penalties": "$0",
    "Contract-specific; amount not supplied": "Depends on your contract",
    "May apply; amount not supplied": "May apply. Ask the lender",
    "Not supplied in commercial guide": FEE_UNKNOWN,
    "Not supplied": FEE_UNKNOWN,
    "See lender": FEE_UNKNOWN,
    "Not applicable underPepperLite": "$0",
    "$245 predetermination; break costs may also apply": "$245, plus any break costs",
    "$700 years 1–2; $500 subsequent years, excluding final year": "$700 in years 1 and 2, then $500 (none in the final year)",
    "$70 administration +max(0,$750−$12 per monthly repayment made);other frequencies differ":
        "$70, plus up to $750 less $12 for each monthly repayment made",
    "$85 administration +35% remaining interest;15% if refinancing with BFS;quote required":
        "$85, plus 35% of the remaining interest (15% if you refinance with this lender)",
    "Variable: no early repayment/termination fee per overview; fixed: not supplied":
        "$0 on a variable rate. Ask the lender about a fixed rate",
}  # fmt: skip


def exit_fee(text: Any) -> str:
    if isinstance(text, str):
        if text in _EXIT_FEE:
            return _EXIT_FEE[text]
        if re.fullmatch(r"\$[\d,]+(?:\.\d+)?", text.strip()):
            return text.strip()
    return FEE_UNKNOWN


def fee_text(text: Any) -> Any:
    """Establishment and monthly fees: '$499', '$0', or 'Ask the lender' (the engine writes 'Quote')."""
    if not isinstance(text, str):
        return text
    if text == "Quote":
        return FEE_UNKNOWN
    return re.sub(r" once$", "", text)


# How long the lender takes to decide (the card's "Decision time" chip). The lender data only says
# "On assessment", which means it depends on the application.
_DECISION_TIME = {"On assessment": "Varies"}


def decision_time(text: Any) -> str:
    return _DECISION_TIME.get(text, "Varies") if isinstance(text, str) else "Varies"


def brokerage_note(offer: dict[str, Any] | None, lender_name: Any) -> str:
    if (offer or {}).get("brokerageCap") and isinstance(lender_name, str):
        return f"reduced to the most {lender_name} allows"
    return "added to your loan"


def anika_card_message(card: dict[str, Any], band: Any, loan: dict[str, Any]) -> str:
    """Anika's note on a lender card, from customer-safe facts only (never the rate build-up)."""
    lead = "This is your top match. " if card.get("best") else ""
    biz = "business " if loan.get("isBusiness") else ""
    published = rate_range(band)  # ends in "p.a.", which also closes the sentence
    if published is None:
        published_txt = ""
    elif " to " in published:
        published_txt = f" Their published rates range from {published}"
    else:
        published_txt = f" Their published rate is {published}"
    comp = f" (comparison rate {card.get('comp')} p.a.)" if card.get("comp") else ""
    monthly = card.get("totalRepayNum")
    month_txt = f", or {money(monthly)} a month," if monthly else ""
    return (
        f"{lead}I estimate {card.get('displayName')} would charge about {card.get('rate')} p.a.{comp} on your "
        f"{money(loan.get('amount'))} {biz}loan.{published_txt} "
        f"Your repayments would be about {money(card.get('weekly'))} a week{month_txt} over {term_words(card.get('term'))}, "
        f"including account fees. The lender confirms your final rate after assessing your application."
    )


# ── repayments and the loan term ────────────────────────────────────────────
def term_words(months: Any) -> str:
    """'5 years', '1 year', '18 months' (a term in prose)."""
    m = int(num(months))
    if m > 0 and m % 12 == 0:
        return plural(m // 12, "year")
    return plural(m, "month")


def term_label(months: Any) -> str | None:
    """The loan term as its own labelled item: '5 years (60 months)', '18 months'."""
    m = int(num(months))
    if m <= 0:
        return None
    return f"{term_words(m)} ({m} months)" if m % 12 == 0 else plural(m, "month")


# ── today's lowest rate on our panel (app/services/market_rates.py) ───────
_MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def date_label(iso: Any) -> str | None:
    """'2026-09-30' → '30 September 2026'."""
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", iso) if isinstance(iso, str) else None
    if not m or not 1 <= int(m.group(2)) <= 12:
        return None
    return f"{int(m.group(3))} {_MONTHS[int(m.group(2)) - 1]} {m.group(1)}"


def lowest_note(above: Any, low: dict[str, Any] | None) -> str | None:
    """How an estimated rate compares with today's lowest rate (one line next to the rate)."""
    if low is None or above is None:
        return None
    if num(above) <= 0:
        return "This is today's lowest rate"
    return f"{pct(above)} p.a. above today's lowest rate of {pct(low.get('rate'))} p.a."


MARKET_LOW_WHY = (
    "Lenders advertise their lowest rate for their strongest applications. That usually means a long credit history with "
    "no missed payments, a steady income and a home they own. I estimate your rate from your own details, so it can be "
    "higher than the lowest rate. The lender confirms your actual rate after assessing your application."
)


def market_low_summary(low: dict[str, Any]) -> str:
    """'Today's lowest rate on our panel is 5.95% p.a. (NOW Finance). Published rates as at 30 September 2026.'"""
    who = f" ({low['lenderName']})" if low.get("lenderName") else ""
    when = date_label(low.get("asOf"))
    return f"Today's lowest rate on our panel is {pct(low.get('rate'))} p.a.{who}." + (f" Published rates as at {when}." if when else "")


# ── income checks (payslips) ────────────────────────────────────────────────
_CHECK_LABEL = {
    "payslips": "Payslips uploaded",
    "recency": "Latest pay date",
    "consecutive": "Pay periods in a row",
    "variance": "Income you entered",
    "ytd": "Pay so far this financial year",
    "employer": "Employer",
    "name": "Name on your payslip",
    "basis": "Type of employment",
    "variable": "Overtime and allowances",
    "integrity": "Payslip figures",
}
_CHECK_GENERIC = {
    "pass": "This looks right.",
    "warn": "We may ask you about this.",
    "fail": "This doesn't match what you entered. We'll check it with you.",
    "pending": "We'll check this once your payslips are uploaded.",
    "info": "We've noted this for the lender.",
}
_PENDING_SLIPS = re.compile(r"^(\d+) payslip\(s\) awaiting review$")
_GAP = re.compile(r"^(\d+) days between pay dates \(expected ~(\d+)\)$")


def _days_ago(d: Any) -> str:
    k = int(num(d))
    return "Paid today" if k == 0 else f"Paid {plural(k, 'day')} ago"


def _check_detail(c: dict[str, Any], inc: dict[str, Any], employment: dict[str, Any]) -> str:
    cid, status, raw = c.get("id"), c.get("status"), c.get("detail") if isinstance(c.get("detail"), str) else ""
    fields = ((inc.get("latest") or {}).get("fields") or {}) if isinstance(inc.get("latest"), dict) else {}
    generic = _CHECK_GENERIC.get(status, "We'll check this with you.")
    count = inc.get("count") or 0
    if cid == "payslips":
        if status == "pending":
            m = _PENDING_SLIPS.match(raw)
            if m and int(m.group(1)) > 0:
                n = int(m.group(1))
                return f"We're reading {plural(n, 'payslip')}. Until then, we're using the income you entered."
            return "No payslips uploaded yet. Until then, we're using the income you entered."
        if count == 1:
            return "We've read 1 payslip. Most lenders ask for 2 in a row."
        return f"We've read {plural(count, 'payslip')}." if count else generic
    if cid == "recency":
        d = inc.get("daysSinceLatest")
        return "We couldn't find the pay date on your payslip." if d is None else f"{_days_ago(d)}."
    if cid == "consecutive":
        m = _GAP.match(raw)
        if m:
            apart = f"Your last 2 pay dates are {plural(int(m.group(1)), 'day')} apart"
            return f"{apart}, as expected." if status == "pass" else f"{apart}. We expected about {plural(int(m.group(2)), 'day')}."
        return generic
    if cid == "variance":
        declared, verified = inc.get("declaredWage"), inc.get("verifiedAnnual")
        if not declared:
            return "You didn't enter a wage on the Income screen, so we've used the figure on your payslips."
        if verified:
            return f"You entered {money(declared)} a year. Your payslips show about {money(verified)} a year."
        return generic
    if cid == "ytd":
        ytd, current = inc.get("ytdAnnual"), inc.get("payslipAnnual")
        if not ytd or not current:
            return generic
        gap = (num(ytd) - num(current)) / num(current) * 100
        if abs(gap) < 0.05:
            return "Your pay so far this financial year matches your current pay."
        side = "above" if gap > 0 else "below"
        return f"Your pay so far this financial year is {to_fixed(abs(gap), 1)}% {side} your current pay."
    if cid == "employer":
        on_slip, entered = fields.get("employer"), employment.get("employer")
        if on_slip and entered:
            return f"Your payslip shows {on_slip}. You entered {entered}."
        if on_slip:
            return f"Your payslip shows {on_slip}. You haven't entered an employer yet."
        return "We couldn't find the employer's name on your payslip."
    if cid == "name":
        name = fields.get("employeeName")
        return f"Your payslip is in the name {name}." if name else generic
    if cid == "basis":
        on_slip, entered = fields.get("employmentBasis"), employment.get("primaryType")
        if not on_slip or not entered:
            return generic
        a, b = employment_words(on_slip), employment_words(entered)
        if status == "pass":
            return f"Your payslip and your answers both say {b}."
        return f"Your payslip says {a}. You told us {b}."
    if cid == "variable":
        v = inc.get("variableAnnual")
        if v:
            return f"About {money(v)} a year comes from overtime or allowances. Lenders may count only part of it."
        return generic
    if cid == "integrity":
        if status == "pass":
            return "The figures add up: your pay before tax, less tax, matches your pay after tax."
        return "Some figures on your payslip don't add up. We'll check them with you."
    return generic


def income_checks(inc: dict[str, Any], employment: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for c in inc.get("checks") or []:
        if not isinstance(c, dict):
            continue
        out.append(
            {
                "id": c.get("id"),
                "label": _CHECK_LABEL.get(c.get("id"), "Payslip check"),
                "status": c.get("status"),
                "detail": _check_detail(c, inc, employment),
            }
        )
    return out


# ── business documentation path ─────────────────────────────────────────────
# Each engine reason code → a lowercase clause, so reasons can be joined into one sentence.
_REASON_RULES: list[tuple[re.Pattern[str], Any]] = [
    (re.compile(r"Low doc is for asset finance only"), lambda m: "this isn't a vehicle or equipment loan"),
    (re.compile(r"ABN (\d+) months \(needs (\d+)\)"),
     lambda m: f"your ABN has been registered for {plural(m.group(1), 'month')} (lenders need at least {m.group(2)})"),
    (re.compile(r"GST (\d+) months \(needs (\d+)\)"),
     lambda m: f"your business has been registered for GST for {plural(m.group(1), 'month')} (lenders need at least {m.group(2)})"),
    (re.compile(r"Not GST registered"), lambda m: "your business isn't registered for GST"),
    (re.compile(r"(?:Unsecured )?[Aa]mount above (\$[\d,]+)"), lambda m: f"the loan amount is over {m.group(1)}"),
    (re.compile(r"ATO debt not on a payment plan"), lambda m: "your ATO debt isn't on a payment plan"),
    (re.compile(r"BAS not up to date"), lambda m: "your Business Activity Statements (BAS) aren't up to date"),
]  # fmt: skip
_REASON_UNKNOWN = "some lender requirements aren't met yet"


def doc_reason(code: Any) -> str:
    """One documentation-path reason as a lowercase clause (unknown codes → a generic clause)."""
    if isinstance(code, str):
        for rx, make in _REASON_RULES:
            if m := rx.fullmatch(code.strip()):
                return make(m)
    return _REASON_UNKNOWN


def doc_reasons(codes: Iterable[Any]) -> list[str]:
    out: list[str] = []
    for c in codes:
        clause = doc_reason(c)
        if clause not in out:
            out.append(clause)
    return out


_EVIDENCE_RULES: list[tuple[re.Pattern[str], Any]] = [
    (re.compile(r"(\d+) months business bank statements \(or last (\d+) BAS\)"),
     lambda m: f"{m.group(1)} months of business bank statements, or your last {m.group(2)} BAS"),
    (re.compile(r"(\d+) months business bank statements"), lambda m: f"{m.group(1)} months of business bank statements"),
    (re.compile(r"Financial statements\W+last (\d+) years"), lambda m: f"Financial statements for the last {m.group(1)} years"),
    (re.compile(r"Signed serviceability declaration"), lambda m: "A signed statement that the business can afford the repayments"),
    (re.compile(r"ATO portal statement"), lambda m: "A statement from your ATO online account"),
    (re.compile(r"Business tax returns"), lambda m: "Business tax returns"),
    (re.compile(r"Director ID"), lambda m: "Director ID"),
    (re.compile(r"Tax invoice for the asset"), lambda m: "Tax invoice for the vehicle or equipment"),
]  # fmt: skip


def evidence(items: Iterable[Any]) -> list[str]:
    out: list[str] = []
    for it in items:
        text = "Other supporting documents the lender asks for"
        if isinstance(it, str):
            for rx, make in _EVIDENCE_RULES:
                if m := rx.fullmatch(it.strip()):
                    text = make(m)
                    break
        if text not in out:
            out.append(text)
    return out


def doc_path_why(pid: Any, biz: dict[str, Any], loan: dict[str, Any], lite: list[str]) -> str:
    """Why this documentation path applies (no trailing full stop: the web adds one)."""
    abn = biz.get("abnMonths")
    gst = biz.get("gstMonths") if biz.get("gstRegistered") else 0
    if pid == "low":
        return (f"Your ABN has been registered for {plural(abn or 0, 'month')} and GST for {plural(gst or 0, 'month')}, "
                f"and {money(loan.get('amount'))} is within the limit for the fewest documents")  # fmt: skip
    if pid == "lite":
        gst_txt = f" and GST for {plural(gst or 0, 'month')}" if loan.get("isAsset") else ""
        return (f"Your ABN has been registered for {plural(abn or 0, 'month')}{gst_txt}, so lenders can assess "
                f"your business on bank statements instead of financial statements")  # fmt: skip
    if not biz.get("lookedUp"):
        return "We'll check your ABN with the Australian Business Register to see if you can provide fewer documents"
    clauses = doc_reasons(lite)
    return (
        f"Lenders will need your financial statements because {join_and(clauses)}"
        if clauses
        else ("Lenders will need your financial statements")
    )


# Documentation path → what the customer reads (PF-15: no "low doc / full doc" jargon).
DOC_PATH_LABEL = {"low": "Fewest documents", "lite": "Bank statements", "full": "Financial statements"}


def doc_path_upgrade(pid: Any, biz: dict[str, Any], low: list[str], lite: list[str]) -> str | None:
    """What stops the next easier path (a full sentence), or None."""
    if pid == "lite" and low:
        return f"The fewest documents option isn't available because {join_and(doc_reasons(low))}."
    if pid == "full" and biz.get("lookedUp") and lite:
        return f"Bank statements alone won't do because {join_and(doc_reasons(lite))}."
    return None


# ── the recommendation ──────────────────────────────────────────────────────
def _lenders(names: Iterable[Any]) -> str:
    return join_and(n for n in names if isinstance(n, str))


def headline(a: dict[str, Any]) -> str | None:
    if ((a.get("profile") or {}).get("loan") or {}).get("product") == "novated":
        return "Novated lease quote review"
    structure = ((a.get("profile") or {}).get("loan") or {}).get("financeStructure")
    if structure in ("finance_lease", "hire_purchase"):
        return "Our team will confirm lender availability and request a quote for your chosen finance structure."
    """A short heading (no trailing full stop: screens add one)."""
    rec = a.get("recommendation") or {}
    status = rec.get("status")
    loan = (a.get("profile") or {}).get("loan") or {}
    if status == "quote":
        purpose = purpose_label(loan)
        purpose_txt = f" for {purpose.lower()}" if isinstance(purpose, str) and loan.get("purpose") != "other" else ""
        return f"Unsecured business loan of {money(loan.get('amount'))}{purpose_txt}"
    if status == "conditional":
        best = a.get("best") or {}
        o, lender = best.get("offer") or {}, best.get("lender") or {}
        if not o or not lender.get("displayName"):
            return "Your top match"
        return (f"{lender['displayName']}: estimated {pct(o.get('rate'))} p.a. (comparison rate {pct(o.get('comp'))} p.a.), "
                f"about {money(o.get('weekly'))} a week or {money(o.get('monthly'))} a month over {term_words(o.get('term'))}")  # fmt: skip
    if status == "incomplete":
        n = len([r for r in a.get("results") or [] if r.get("decision") == "incomplete"])
        if n:
            return f"So far, {plural(n, 'loan option')} {'fits' if n == 1 else 'fit'} what you've entered"
        return "We need a few more details to finish checking"
    if status == "no_match":
        quotes = rec.get("quoteRequired") or []
        if quotes:
            return f"No lender with published rates fits yet, but {plural(len(quotes), 'lender')} can give you a quote"
        return "No lender fits this application as entered"
    return None


_GENERIC_NEXT = "Talk to us about your options. We can help you find a lender that fits."


def _scenario_text(sc: dict[str, Any], profile: dict[str, Any]) -> str | None:
    n, names = sc.get("count") or 0, _lenders(sc.get("lenders") or [])
    fits = f"{plural(n, 'loan option')} would then fit ({names})"
    loan = profile.get("loan") or {}
    sid = sc.get("id")
    if sid == "consolidate":
        debts = [li for li in profile.get("liabilities") or []
                 if not li.get("consolidate") and li.get("type") != "homeloan" and num(li.get("balance")) > 0]  # fmt: skip
        payout = sum(num(li.get("balance")) for li in debts)
        amount = max(num(loan.get("amount")), payout) if loan.get("purpose") == "debt" else num(loan.get("amount")) + payout
        change = f" Your loan amount would become {money(amount)}." if amount != num(loan.get("amount")) else ""
        return f"Paying out {_debt_phrase(debts)} with this loan could help: {fits}.{change}"
    if sid == "term":
        m = re.search(r"\d+", str(sc.get("label") or ""))
        term = f"A longer term of {m.group(0)} months" if m else "A longer loan term"
        return f"{term} would lower your repayments, and {fits}."
    if sid == "amount":
        m = re.search(r"\$[\d,]+", str(sc.get("label") or ""))
        amount = f"Borrowing about {m.group(0)}" if m else "Borrowing a smaller amount"
        return f"{amount} could help: {fits}."
    return None


def suggestion(a: dict[str, Any]) -> str | None:
    if ((a.get("profile") or {}).get("loan") or {}).get("product") == "novated":
        return "A lease specialist needs to confirm employer participation and arrange a provider quote."
    structure = ((a.get("profile") or {}).get("loan") or {}).get("financeStructure")
    if structure in ("finance_lease", "hire_purchase"):
        return "Our team will confirm lender availability and request a quote for your chosen finance structure."
    """What the customer can do next, rebuilt from the assessment's structured facts."""
    rec = a.get("recommendation") or {}
    text = rec.get("suggestion")
    if not isinstance(text, str):
        return None
    status = rec.get("status")
    profile = a.get("profile") or {}
    biz = a.get("business") or {}
    if status == "quote" or a.get("noPolicy"):
        if text.startswith("Cover is"):
            max_loan = (biz.get("svc") or {}).get("maxLoan")
            amount = f"Borrowing about {money(max_loan)}" if num(max_loan) > 0 else "Borrowing less"
            return (f"Your business cash flow doesn't comfortably cover these repayments yet. {amount} or choosing a "
                    f"longer term may help before we ask lenders for quotes.")  # fmt: skip
        return ("Lenders set rates for unsecured business loans individually. We'll ask them for quotes, and they'll "
                "look at your business bank statements and BAS.")  # fmt: skip
    if status == "incomplete":
        if biz:
            return "We'll check that the business can afford the repayments as soon as you add your turnover and net profit."
        return "We'll check whether you can comfortably afford the repayments as soon as you enter your income."
    if text.startswith("Declared income is"):
        inc = a.get("income") or {}
        verified = inc.get("verifiedAnnual")
        shows = (
            f"Your payslips show about {money(verified)} a year, which is less than you entered."
            if verified
            else ("Your payslips show a lower income than you entered.")
        )
        return f"{shows} Check the amounts on the Income screen. Some lenders may still fit using the income on your payslips."
    if text.startswith("Not serviceable"):
        return ("The repayments would leave too little each month after your living expenses and other debts. "
                "A smaller amount, a longer term or a larger deposit may help.")  # fmt: skip
    if text.startswith("Request quotes from"):
        names = rec.get("quoteRequired") or []
        who = _lenders(names) if names else "Some lenders"
        verb = "sets its rates" if len(names) == 1 else "set their rates"
        return (f"{who} can consider this application, but {verb} individually. "
                f"We'll ask for a quote once your application is complete.")  # fmt: skip
    if text.startswith("Review the failed rules"):
        return "Changing the amount, term or deposit may help, or you can talk to us about your options."
    for sc in rec.get("scenarios") or []:
        if isinstance(sc, dict) and sc.get("count") and isinstance(sc.get("label"), str) and text.startswith(sc["label"]):
            return _scenario_text(sc, profile) or _GENERIC_NEXT
    return _GENERIC_NEXT


_DATA_NEEDED = re.compile(r": Data needed to test this rule$")


def conditions(a: dict[str, Any]) -> list[str]:
    """Outstanding items the customer can act on (documents, profiles still to complete); never rule
    names awaiting data the lender or the credit check supplies."""
    rec = a.get("recommendation") or {}
    if rec.get("status") not in ("quote", "incomplete"):
        return []
    biz_profile = ((a.get("business") or {}).get("profile")) or {}
    out: list[str] = []
    for c in rec.get("conditions") or []:
        if not isinstance(c, str) or _DATA_NEEDED.search(c):
            continue
        if re.match(r"^\d+ director profile", c):
            n = max(0, int(num(biz_profile.get("profilesRequired")) - num(biz_profile.get("profilesComplete")))) or int(c.split()[0])
            item = (f"{plural(n, 'director')} still {'needs' if n == 1 else 'need'} to complete "
                    f"{'their profile' if n == 1 else 'their profiles'}")  # fmt: skip
        elif c.startswith("ATO debt"):
            item = "Set up a payment plan for your ATO debt"
        elif m := re.match(r"^(\d+) months business bank statements", c):
            item = f"{m.group(1)} months of business bank statements, so lenders can assess your cash flow"
        elif c.startswith("Payslip verification"):
            item = "Upload your recent payslips"
        elif c.startswith("Business financials"):
            item = "Add your business turnover and net profit"
        elif c.startswith("ABN verified"):
            item = (
                "Enter your business ABN"
                if "Enter the business ABN" in c
                else ("We'll check your ABN with the Australian Business Register")
            )
        else:
            item = "A few more details to complete"
        if item not in out:
            out.append(item)
    return out


# ── what could help when no lender fits (the engine's what-if scenarios) ───
def _fits(n: Any, names: Any) -> str:
    who = _lenders(names or [])
    k = int(num(n))
    return f"{plural(k, 'loan option')} could then fit ({who})" if who else f"{plural(k, 'loan option')} could then fit"


def what_if_text(kind: str, sc: dict[str, Any], *, amount: Any = None, deposit_extra: Any = None, term: Any = None,
                 debts: list[dict[str, Any]] | None = None, noun: Any = None) -> tuple[str, str]:
    """(title, detail) for one change the customer can try. Anika's voice, never a promise."""
    fits = _fits(sc.get("count"), sc.get("lenders")) if sc else ""
    if kind == "amount":
        return f"Borrow about {money(amount)}", f"I've checked a smaller loan for you: {fits}."
    if kind == "deposit":
        return (f"Add {money(deposit_extra)} to your deposit",
                f"You'd borrow about {money(amount)} for the same {noun or 'purchase'}, and {fits}.")  # fmt: skip
    if kind == "term":
        years = int(num(term)) // 12 if int(num(term)) % 12 == 0 else None
        return (f"Choose a {years} year term" if years else f"Choose a {int(num(term))} month term",
                f"A longer term lowers each repayment, although you'd pay more interest overall. {sentence_start(fits)}.")  # fmt: skip
    if kind == "consolidate":
        change = f" Your loan amount would become about {money(amount)}." if amount else ""
        n = len(debts or [])
        return (f"Pay out {_debt_phrase(debts or [])} with this loan",
                f"You'd make one repayment instead of {n + 1}. {sentence_start(fits)}.{change}")  # fmt: skip
    if kind == "joint":
        return ("Apply with your partner",
                "If your partner applies with you as a joint applicant, lenders can count their income too. "
                "I'll check again once they've added their details.")  # fmt: skip
    return "Change your answers", _GENERIC_NEXT
