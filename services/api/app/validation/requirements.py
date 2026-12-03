"""
MANDATORY INFORMATION PER SCREEN
Same rules as apps/web/src/validations/screenRequirements.ts, which lists what is missing before
Continue; this is the enforcing copy.

next() in the web app refuses to move on while any item here is missing; the
API re-checks the same rules server-side. Each item names a `target` (CSS
selector) so the client can scroll to the field.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from app.aion._compat import NOT_WS_AT, digits_only, js_len, js_trim, prop, split_ws, strict_eq
from app.engine import consolidation as consolidation_rules
from app.engine.applicant_profile import age_from, financed_assets
from app.engine.collateral import POLICY as COLLATERAL_POLICY
from app.engine.collateral import minimum_loan as collateral_minimum
from app.engine.finance import num
from app.engine.js import find, includes, js_entries, js_str, nullish, truthy
from app.engine.reference import ASSESSMENT, INCOME_TYPES, is_asset_product

EMAIL_RE = re.compile(f"{NOT_WS_AT}+@{NOT_WS_AT}+\\.{NOT_WS_AT}{{2,}}")


def _email_ok(v: Any) -> bool:
    """EMAIL_RE.test(v || '')"""
    return EMAIL_RE.fullmatch(js_str(v) if truthy(v) else "") is not None


def digits(v: Any) -> str:
    return digits_only(js_str(v) if truthy(v) else "")


def is_au_mobile(v: Any) -> bool:
    """Australian mobile: 04xxxxxxxx (stored as 9 digits after +61, or 10 with leading 0)."""
    d = digits(v)
    return bool(re.fullmatch(r"4[0-9]{8}", d) or re.fullmatch(r"04[0-9]{8}", d) or re.fullmatch(r"614[0-9]{8}", d))


def is_au_landline(v: Any) -> bool:
    """Business landline: (02)/(03)/(07)/(08) xxxx xxxx, or 13xx xx / 1300 / 1800. Not a mobile."""
    d = digits(v)
    return bool(re.fullmatch(r"0[2378][0-9]{8}", d) or re.fullmatch(r"1[38]00[0-9]{6}", d) or re.fullmatch(r"13[0-9]{4}", d))


def landline_error(v: Any) -> str | None:
    d = digits(v)
    if not d:
        return "Enter your employer's phone number."
    if re.fullmatch(r"0?4[0-9]{8}", d):
        return "Enter your employer's landline, not a mobile number."
    return None if is_au_landline(v) else "Enter a landline with the area code, for example (07) 3123 4567, or a 1300, 1800 or 13 number."


EMPLOYED = ["full-time", "part-time", "casual", "contract"]
EMP_LABEL = {"full-time": "Full time job", "part-time": "Part time job", "casual": "Casual job", "contract": "Contract job", "self-employed": "Self employed"}
# Lenders need three years of employment history: the current role plus previous roles.
EMPLOYMENT_HISTORY_MONTHS = 36


def _months_in(e: Any) -> int:
    """Years and months in a role (the same sum the employment form shows)."""
    e = _obj(e)
    try:
        years = max(0, int(float(e.get("years") or 0)))
    except (TypeError, ValueError):
        years = 0
    try:
        months = min(11, max(0, int(float(e.get("months") or 0))))
    except (TypeError, ValueError):
        months = 0
    return years * 12 + months


def _duration(months: int) -> str:
    y, m = divmod(max(0, months), 12)
    parts = ([f"{y} year{'s' if y != 1 else ''}"] if y else []) + ([f"{m} month{'s' if m != 1 else ''}"] if m else [])
    return " ".join(parts) or "0 months"


def _trim(v: Any) -> str | None:
    """v?.trim()"""
    if v is None:
        return None
    if not isinstance(v, str):
        raise TypeError("v.trim is not a function")
    return js_trim(v)


def _obj(v: Any) -> Any:
    """v || {}"""
    return v if truthy(v) else {}


def _answered(v: Any) -> bool:
    """A choice that has been made (0 and false count; '', null and undefined don't)."""
    return v is not None and not (isinstance(v, str) and v == "")


MIN_APPLICANT_AGE: int = ASSESSMENT["minApplicantAge"]
UNDER_AGE_LABEL = f"You need to be {MIN_APPLICANT_AGE} or older to apply"
MIDDLE_NAME_LABEL = "Enter your middle name, or tick I don't have a middle name"


def latest_today() -> datetime:
    """Today's date in the furthest-ahead time zone (UTC+14): the browser checks with the customer's own
    date, so the server never blocks someone on their 18th birthday that the browser let through."""
    return (datetime.now(UTC) + timedelta(hours=14)).replace(tzinfo=None)


def is_under_age(dob: Any, today: datetime) -> bool:
    """The date of birth is known and they're under the minimum age on `today`."""
    age = age_from(dob, today)
    return age is not None and age < MIN_APPLICANT_AGE


def profile(state: dict, a: Any = None, today: datetime | None = None) -> list[dict]:
    out: list[dict] = []
    today = today or latest_today()

    def need(ok: Any, label: str, target: str) -> None:
        if not truthy(ok):
            out.append({"label": label, "target": target})

    need(_trim(state.get("firstName")), "Enter your first name", 'input[placeholder="First name"]')
    # A middle name matches their ID and credit file; not everyone has one (then they tick the box).
    need(_trim(state.get("middleName")) or state.get("noMiddleName") is True, MIDDLE_NAME_LABEL, '[data-req="middle-name"]')
    need(_trim(state.get("lastName")), "Enter your last name", 'input[placeholder="Last name"]')
    need(state.get("dob"), "Enter your date of birth", '[data-req="dob"]')
    need(not truthy(state.get("dob")) or not is_under_age(state.get("dob"), today), UNDER_AGE_LABEL, '[data-req="dob"]')
    need(is_au_mobile(state.get("mobile")), "Enter a mobile number starting with 04", "#profile-mobile")
    need(_email_ok(state.get("email")), "Enter your email address", 'input[type="email"]')
    # Material answers start unset and must be chosen (DS-7).
    need(state.get("residency"), "Choose your residency status", '[data-req="residency"]')
    need(state.get("relationshipStatus"), "Choose your relationship status", '[data-req="relationship"]')
    need(_answered(state.get("dependants")), "Choose how many dependants you have", '[data-req="dependants"]')
    addr = prop(prop(state.get("addresses"), 0), "address")
    need(js_len(js_trim(addr if truthy(addr) else "")) > 5, "Enter your home address", ".places-field input")
    need(state.get("livingStatus"), "Choose your living situation", '[data-req="living"]')
    types = [t for t in (state.get("employmentTypes") if truthy(state.get("employmentTypes")) else []) if truthy(t)]
    need(len(types), "Choose your employment type", '.emp-type-grid, [data-req="employment"]')
    if state.get("loanType") == "novated":
        need(_obj(state.get("novatedLease")).get("employerSupport") in ("yes", "no"),
             "Tell us if your employer offers novated leasing", '[data-req="lease-employer"]')
    for t in [t for t in types if includes(EMPLOYED, t)]:
        e = _obj(prop(prop(state.get("empHistory"), t), 0))
        need(_trim(e.get("employer")), f"{EMP_LABEL[t]}: enter your employer's name", f'[data-req="employer-{t}"]')
        need(not landline_error(e.get("phone")), f"{EMP_LABEL[t]}: enter your employer's landline", f"#employer-phone-{t}")
    # Couples: personal loans ask about a partner's income; asset loans may add a joint applicant
    couple = includes(["married", "defacto"], state.get("relationshipStatus"))
    personal_use = state.get("loanUse") != "business" and not truthy(state.get("flowOverride"))
    asset = includes(["car", "caravan", "motorbike", "motorhome"], state.get("loanType"))
    if couple and personal_use and not asset:
        ps = state.get("partnerSupport")
        need(ps is True or ps is False, "Tell us if your partner's income helps with living expenses", '[data-req="partner"]')
        if truthy(ps):
            pt = _obj(state.get("partner"))
            first = _trim(pt.get("firstName"))
            need(_trim(pt.get("lastName")) if truthy(first) else first, "Enter your partner's full name", "#pt-first")
            need(is_au_mobile(pt.get("mobile")), "Enter your partner's mobile number", "#pt-mobile")
            need(_email_ok(pt.get("email")), "Enter your partner's email address", "#pt-email")
            need(num(pt.get("income")) > 0 and pt.get("frequency"), "Enter your partner's income and how often they're paid", "#pt-income")
    if couple and personal_use and asset and truthy(state.get("jointApplicant")):
        j = _obj(state.get("joint"))
        name = _trim(j.get("name"))
        need(name is not None and len(split_ws(name)) >= 2, "Enter your joint applicant's full name", "#jt-name")
        need(is_au_mobile(j.get("mobile")), "Enter your joint applicant's mobile number", "#jt-mobile")
        need(_email_ok(j.get("email")), "Enter your joint applicant's email address", "#jt-email")
        need(j.get("sameAddress"), "Confirm you live together and are married or in a de facto relationship", ".jt-confirm")
        need(j.get("token"), "Send your joint applicant their secure link", ".jt-cta")
    if includes(types, "self-employed"):
        e = _obj(prop(prop(state.get("empHistory"), "self-employed"), 0))
        need(_trim(e.get("employer")), "Self employed: enter your business name or ABN", '[data-req="employer-self-employed"]')
    # Time in each current role, and three years of history for the main one (current plus previous roles).
    for t in types:
        label = EMP_LABEL.get(t, "Your employment")
        e = _obj(prop(prop(state.get("empHistory"), t), 0))
        need(_answered(e.get("years")), f"{label}: enter your years in role", f'[data-req="emp-years-{t}"]')
    if types:
        main = types[0]
        history = prop(state.get("empHistory"), main)
        total = sum(_months_in(e) for e in (history if isinstance(history, list) else []))
        if total < EMPLOYMENT_HISTORY_MONTHS:
            need(False, f"Lenders need 3 years of employment history. Add {_duration(EMPLOYMENT_HISTORY_MONTHS - total)} of previous employment",
                 f'[data-req="emp-history-{main}"]')
    return out


def income(state: dict, a: Any = None) -> list[dict]:
    types = state.get("incomeTypes") if truthy(state.get("incomeTypes")) else []
    if not len(types):
        return [{"label": "Choose at least one type of income", "target": '[data-req="income-types"]'}]
    out: list[dict] = []
    for t in types:
        e = _obj(prop(state.get("incomeEntries"), t))
        name = js_str(nullish(prop(find(INCOME_TYPES, lambda x, t=t: strict_eq(x.get("id"), t)), "label"), t))
        ts = js_str(t)
        if not num(e.get("amount")) > 0:
            out.append({"label": f"{name}: enter the amount", "target": f'[data-req="income-{ts}"]'})
        if not truthy(e.get("frequency")):
            out.append({"label": f"{name}: choose how often you get it", "target": f'[data-req="income-{ts}"]'})
    return out


LIAB_NAME = {"creditcard": "Credit card", "personalloan": "Personal loan", "vehicle": "Vehicle loan", "bnpl": "Buy now pay later", "other": "Other debt"}


def _blank_balance(it: dict) -> bool:
    """it.currentBalance === undefined || it.currentBalance === ''"""
    if "currentBalance" not in it:
        return True
    v = it["currentBalance"]
    return isinstance(v, str) and v == ""


def liabilities(state: dict, a: Any = None) -> list[dict]:
    out: list[dict] = []
    # Something chosen, a home loan carried over from Assets, or "I don't have any debts" (PF-9).
    chosen = any(truthy(v) for _, v in js_entries(_obj(state.get("liabilities")))) or len(js_entries(_obj(state.get("realEstateLinks")))) > 0
    if not chosen and not any(financed_assets(state)) and not truthy(state.get("noLiabilities")):
        out.append({"label": "Choose the debts you have, or tell us you don't have any", "target": '[data-req="liabilities"]'})
    for typ, data in js_entries(_obj(state.get("liabilitiesData"))):
        if typ == "homeloan" or not truthy(prop(state.get("liabilities"), typ)):
            continue
        items = js_entries(_obj(data.get("items")))
        base = nullish(LIAB_NAME.get(typ), typ)
        if not items:
            out.append({"label": f"{base}: add the details, or turn this off", "target": f'[data-req="liab-{typ}"]'})
        for i, (iid, it) in enumerate(items):
            name = f"{base}{f' {i + 1}' if len(items) > 1 else ''}"
            t = f'[data-req="liab-{typ}-{iid}"]'
            if not truthy(_trim(it.get("lender"))):
                out.append({"label": f"{name}: enter the lender", "target": t})
            if typ == "creditcard":
                if not num(it.get("cardLimit")) > 0:
                    out.append({"label": f"{name}: enter the credit limit", "target": t})
                if _blank_balance(it):
                    out.append({"label": f"{name}: enter the balance", "target": t})
            else:
                if _blank_balance(it):
                    out.append({"label": f"{name}: enter the balance owing", "target": t})
                if it.get("source") != "hecs" and not num(it.get("monthlyRepayments")) > 0:  # HECS-HELP can be nil below the threshold
                    out.append({"label": f"{name}: enter the monthly repayment", "target": t})
    # Debt consolidation (personal loan): at least one debt to pay out, a loan that covers it, and a plan for any extra.
    plan = consolidation_rules.summary(state)
    if plan is not None:
        if plan["count"] == 0:
            out.append({"label": "Choose the debts to consolidate: tap Consolidate on each personal loan, credit card or buy now pay later account",
                        "target": '[data-req="consolidation"]'})
        elif plan["shortfall"] > 0:
            out.append({"label": "Your loan amount needs to cover the debts you're consolidating", "target": '[data-req="consolidation"]'})
        elif plan["needsSurplusUse"]:
            out.append({"label": "Tell us what the rest of your loan is for, or lower your loan amount", "target": '[data-req="consolidation-surplus"]'})
        elif plan["surplusUse"] == "other" and plan["surplus"] > 0 and not _trim(state.get("consolidationSurplusNote")):
            out.append({"label": "Tell us what the rest of your loan is for", "target": '[data-req="consolidation-surplus"]'})
        elif plan["surplusUse"] == consolidation_rules.LOWER_LOAN and plan["surplus"] > 0:
            out.append({"label": "Lower your loan amount to the amount you're consolidating", "target": '[data-req="consolidation-surplus"]'})
    for lid, link in js_entries(_obj(state.get("realEstateLinks"))):
        t = f'[data-req="liab-homeloan-{lid}"]'
        if not truthy(_trim(link.get("lender"))):
            out.append({"label": "Home loan: add the lender on the Assets screen", "target": t})
        if not num(link.get("currentBalance")) > 0:
            out.append({"label": "Home loan: add the balance on the Assets screen", "target": t})
        if not num(link.get("monthlyRepayment")) > 0:
            out.append({"label": "Home loan: add the monthly repayment on the Assets screen", "target": t})
    return out


def lenders(state: dict, a: Any) -> list[dict]:
    cards = prop(a, "cards")
    if not truthy(prop(cards, "length")):
        return []
    sel = state.get("selectedLender")
    ok = truthy(sel) and any(strict_eq(c.get("id"), sel) for c in cards)
    return [] if ok else [{"label": "Choose one of your top matches", "target": ".lo-grid"}]


def privacy(state: dict, a: Any = None) -> list[dict]:
    required = (0, 1, 2, 4, 5, 3) if state.get("flowOverride") == "director" else (0, 1, 2, 4, 5)
    checked = state.get("checkedConsents") if truthy(state.get("checkedConsents")) else []
    # The first declaration that isn't ticked yet (the web gives each one data-req="consent-N").
    first = next((i for i in required if not includes(checked, i)), None)
    return [] if first is None else [{"label": "Tick each declaration to give your consent", "target": f'[data-req="consent-{first}"]'}]


def loandetails(state: dict, a: Any = None) -> list[dict]:
    lease = state.get("loanType") == "novated"
    out: list[dict] = []
    if lease:
        if state.get("vehicleCondition") not in ("new", "demo"):
            out.append({"label": "Choose New or Demo", "target": '[data-req="vehicle-condition"]'})
        annual_km = num(_obj(state.get("novatedLease")).get("annualKm"))
        if not (1 <= annual_km <= 100_000 and float(annual_km).is_integer()):
            out.append({"label": "Enter estimated annual kilometres", "target": "#lease-annual-km"})
    if state.get("loanType") in ("bizvehicle", "equipment") and state.get("financeStructure") not in ("chattel_mortgage", "finance_lease", "hire_purchase"):
        out.append({"label": "Choose a finance structure", "target": '[data-req="finance-structure"]'})
    if state.get("loanType") in ("bizvehicle", "equipment") and state.get("equipmentClass") not in ("primary", "secondary", "tertiary"):
        out.append({"label": "Choose a business asset class", "target": '[data-req="business-asset-class"]'})
    if state.get("loanType") in ("bizvehicle", "equipment") and not isinstance(state.get("directorPropertyOwner"), bool):
        out.append({"label": "Tell us if any director owns property", "target": '[data-req="director-property-owner"]'})
    if lease or is_asset_product(state.get("loanType")):
        if (state.get("purchaseType") != "dealer" if lease else not truthy(state.get("purchaseType"))):
            out.append({"label": "Choose where you're buying from", "target": '[data-req="purchase-type"]'})
        if state.get("vehicleFound") is not True and state.get("vehicleFound") is not False:
            out.append({"label": "Tell us if you've found what you're buying", "target": '[data-req="vehicle-found"]'})
    if private_not_used(state):
        out.append({"label": "A private sale is a used vehicle: choose Used", "target": '[data-req="vehicle-condition"]'})
    if needs_private_seller(state):
        out += private_sale(state)
    if needs_dealer_contact(state):
        out += dealer_sale(state)
    term = num(state.get("loanTerm"))
    if not term or (state.get("loanType") != "bizunsecured" and term not in ((12, 24, 36, 48, 60) if lease else (24, 36, 48, 60, 72, 84))):
        out.append({"label": "Choose a loan term", "target": '[data-req="loan-term"]'})
    if not lease and state.get("securityType") == "digital":
        # Loan details only checks the loan can use it; the currency is connected on its own step.
        status = digital_offer(state)
        if status:
            out.append({"label": DIGITAL_COLLATERAL_MISSING[status], "target": '[data-req="security-type"]'})
    return out


def needs_private_seller(state: dict) -> bool:
    """Buying a vehicle privately and found it: the seller and the vehicle are needed."""
    return (is_asset_product(state.get("loanType")) and state.get("loanType") != "equipment"
            and state.get("purchaseType") == "private" and state.get("vehicleFound") is True)


def needs_dealer_contact(state: dict) -> bool:
    """Buying a vehicle from a dealer and found it: the vehicle, the dealership and the salesperson are needed."""
    return ((state.get("loanType") == "novated" or is_asset_product(state.get("loanType")))  and state.get("loanType") != "equipment"
            and state.get("purchaseType") == "dealer" and state.get("vehicleFound") is True)


def private_not_used(state: dict) -> bool:
    """Private sales are used vehicles only (no new or demo)."""
    return (is_asset_product(state.get("loanType")) and state.get("loanType") != "equipment"
            and state.get("purchaseType") == "private" and state.get("vehicleCondition") in ("new", "demo"))


def _text(v: Any) -> str:
    return (js_str(v) if truthy(v) else "").strip()


def dealer_sale(state: dict) -> list[dict]:
    out: list[dict] = []
    if not vehicle_identified(state.get("vehicle")):
        out.append({"label": "Find the vehicle by its year, make, model and badge, or its rego or VIN", "target": '[data-req="vehicle-identify"]'})
    d = state.get("dealer") if isinstance(state.get("dealer"), dict) else {}
    if len(_text(d.get("name"))) < 2:
        out.append({"label": "Enter the dealership name", "target": "#dealer-name"})
    if len(_text(d.get("salesperson"))) < 2:
        out.append({"label": "Enter your salesperson's name", "target": "#dealer-salesperson"})
    if not au_phone_ok(d.get("phone")):
        out.append({"label": "Enter your salesperson's phone number", "target": "#dealer-phone"})
    if not _email_ok(_text(d.get("email"))):
        out.append({"label": "Enter your salesperson's email address", "target": "#dealer-email"})
    return out


def vehicle_identified(v: Any) -> bool:
    """Found by a rego or VIN lookup, or chosen by year, make, model and badge."""
    return isinstance(v, dict) and all(truthy(v.get(k)) for k in ("year", "make", "model")) and (truthy(v.get("vin")) or truthy(v.get("badge")))


def full_name_ok(v: Any) -> bool:
    """First and last name at least."""
    return len([w for w in (js_str(v) if v is not None else "").split() if any(ch.isalpha() for ch in w)]) >= 2


def au_phone_ok(v: Any) -> bool:
    return is_au_mobile(v) or is_au_landline(v)


def private_sale(state: dict) -> list[dict]:
    out: list[dict] = []
    if not vehicle_identified(state.get("vehicle")):
        out.append({"label": "Find the vehicle by its year, make, model and badge, or its rego or VIN", "target": '[data-req="vehicle-identify"]'})
    s = state.get("privateSeller") if isinstance(state.get("privateSeller"), dict) else {}
    if not full_name_ok(s.get("fullName")):
        out.append({"label": "Enter the seller's full name", "target": "#seller-name"})
    if not au_phone_ok(s.get("phone")):
        out.append({"label": "Enter the seller's phone number", "target": "#seller-phone"})
    if not _email_ok((js_str(s.get("email")) if truthy(s.get("email")) else "").strip()):
        out.append({"label": "Enter the seller's email address", "target": "#seller-email"})
    return out


def digital_offer(state: dict) -> str | None:
    """not_offered | below_minimum when the loan can't use digital currency security, else None."""
    minimum = collateral_minimum(state.get("loanType"))
    if minimum is None:
        return "not_offered"
    return "below_minimum" if num(state.get("loanAmount")) < minimum else None


def digitalsecurity(state: dict, a: Any = None) -> list[dict]:
    """Digital currency security step (after Privacy and consent): connected, in the applicant's name,
    pledged to cover the loan and declared. The status is the server's (hardening), never the browser's."""
    if state.get("securityType") != "digital":
        return []
    status = prop(state.get("digitalCollateral"), "status") or "connect"
    label = DIGITAL_COLLATERAL_MISSING.get(status)
    return [{"label": label, "target": '[data-req="digital-collateral"]'}] if label else []


# What still stops digital currency security (app/engine/collateral.py statuses; "ready" stops nothing).
DIGITAL_COLLATERAL_MISSING: dict[str, str] = COLLATERAL_POLICY["continueChecks"]


HOMEOWNER = ["mortgage", "owner"]


def assets(state: dict, a: Any = None) -> list[dict]:
    """Something chosen on the Assets screen, or "I don't have any" (PF-9); a home owner adds the home (and its mortgage)."""
    out: list[dict] = []
    owned = _obj(state.get("assets"))
    if not any(truthy(v) for _, v in js_entries(owned)) and not truthy(state.get("noAssets")):
        out.append({"label": "Choose the assets you own, or tell us you don't have any", "target": '[data-req="assets"]'})
    items = _obj(prop(prop(state.get("assetsData"), "realestate"), "items"))
    if includes(HOMEOWNER, state.get("livingStatus")) and not truthy(prop(owned, "realestate")):
        out.append({"label": "You own your home: add it under Property", "target": '[data-req="asset-realestate"]'})
    elif state.get("livingStatus") == "mortgage" and not any(truthy(prop(it, "financeEnabled")) for _, it in js_entries(items)):
        out.append({"label": "You have a mortgage: turn on the loan option for your home", "target": '[data-req="asset-realestate"]'})
    for category, item in financed_assets(state):
        if not _trim(item.get("lender")) or num(item.get("currentBalance")) <= 0 or num(item.get("monthlyRepayment")) <= 0:
            out.append({"label": "Add the lender, balance owing and monthly repayment for your financed asset",
                        "target": f'[data-req="asset-{category}"]'})
    return out


RENTER = ["rent---agent", "rent---private"]


def expenses(state: dict, a: Any = None) -> list[dict]:
    """Living expenses are confirmed by the customer (Anika's figures are only a suggestion, DS-7); renters give their rent."""
    out: list[dict] = []
    if includes(RENTER, state.get("livingStatus")):
        r = _obj(state.get("rent"))
        if state.get("livingStatus") == "rent---private" and not _trim(r.get("landlordName")):
            out.append({"label": "Enter the property owner’s full name", "target": "#private-landlord-name"})
        if state.get("livingStatus") == "rent---private":
            email = _trim(r.get("landlordEmail")) or ""
            phone = _trim(r.get("landlordPhone")) or ""
            if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
                out.append({"label": "Enter the property owner’s email", "target": "#private-landlord-email"})
            if not re.fullmatch(r"\+?[\d ()-]+", phone) or not 8 <= len(digits(phone)) <= 15:
                out.append({"label": "Enter the property owner’s phone number", "target": "#private-landlord-phone"})
        sole = r.get("sole")
        if sole != "yes" and sole != "no":
            out.append({"label": "Tell us if you're the only person on the lease", "target": '[data-req="rent"]'})
        elif not num(r.get("amount") if sole == "yes" else r.get("fullAmount")) > 0:
            out.append({"label": "Enter your rent", "target": '[data-req="rent"]'})
    if not truthy(state.get("expensesConfirmed")):
        out.append({"label": "Check your living expenses, then confirm them", "target": '[data-req="expenses-confirm"]'})
    return out


_ABN_WEIGHTS = (10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19)


def valid_abn(v: Any) -> bool:
    """ABN checksum (apps/web/src/services/abnLookup.ts isValidAbn)."""
    d = [int(c) for c in digits(v)]
    if len(d) != 11:
        return False
    d[0] -= 1
    return sum(x * w for x, w in zip(d, _ABN_WEIGHTS, strict=True)) % 89 == 0


_AU_STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]
_SHARE_STRUCTURES = ["company", "trust"]  # a company, or the company that acts as trustee


def business(state: dict, a: Any = None) -> list[dict]:
    """A checksum-valid ABN and the legal entity name (looked up or entered manually; the API verifies the
    ABN on the ABR itself: app/services/abr.py), the structure, the business address and the industry (BZ-2)."""
    b = _obj(state.get("business")) or {}
    out: list[dict] = []

    def need(ok: Any, label: str, target: str) -> None:
        if not truthy(ok):
            out.append({"label": label, "target": target})

    need(valid_abn(b.get("abn")) and truthy(_trim(b.get("entityName"))), "Look up your ABN or enter your business details", '#abn, [data-req="abn"]')
    need(b.get("structure"), "Choose your business structure", '[data-req="structure"]')
    need(_trim(b.get("address")), "Enter the business street address", "#bizaddr")
    need(includes(_AU_STATES, b.get("state")), "Choose the state the business is in", "#bizstate")
    need(re.fullmatch(r"[0-9]{4}", js_str(b.get("postcode") or "")), "Enter the business postcode", "#bizpc")
    need(b.get("industryCode"), "Choose the industry the business is in", "#industry")
    return out


def _blank(v: Any) -> bool:
    """v === undefined || v === null || v === ''"""
    return v is None or v == ""


def directors(state: dict, a: Any = None) -> list[dict]:
    """Everyone who owns or runs the business, each with a name; who the applicant is; and for a company
    (or a trustee company) each person's shareholding, adding up to 100%."""
    people = [d for d in (state.get("directors") or []) if isinstance(d, dict)]
    if not people:
        return [{"label": "Add each director, partner or owner of the business", "target": ".dr-add"}]
    out: list[dict] = []
    shares = includes(_SHARE_STRUCTURES, (_obj(state.get("business")) or {}).get("structure"))
    all_shares = True
    for i, d in enumerate(people):
        did = js_str(d.get("id"))
        name = _trim(d.get("name")) if isinstance(d.get("name"), str) else ""
        who = name or f"Person {i + 1}"
        if not name:
            out.append({"label": f"{who}: enter their full legal name", "target": f"#dr-name-{did}"})
        if shares and _blank(d.get("shareholding")):
            all_shares = False
            out.append({"label": f"{who}: enter their shareholding, or 0 if none", "target": f"#dr-share-{did}"})
    if not any(truthy(d.get("isApplicant")) for d in people):
        out.append({"label": "Choose which person is you", "target": ".dr-me"})
    if shares and all_shares and abs(sum(num(d.get("shareholding")) for d in people) - 100) > 0.001:
        out.append({"label": "Make the shareholdings add up to 100%", "target": ".dr-share-total"})
    return out


RULES: dict[str, Callable[[dict, Any], list[dict]]] = {
    "loandetails": loandetails, "business": business, "directors": directors,
    "profile": profile, "income": income, "assets": assets, "liabilities": liabilities, "expenses": expenses,
    "lenders": lenders, "privacy": privacy, "digitalsecurity": digitalsecurity,
}


def missing_for(screen_id: str, state: dict, assessment: Any, now: datetime | None = None) -> list[dict]:
    """Missing mandatory items for a screen id ([] when complete). `now` dates the age rule
    (default: latest_today()); the frozen fixtures pass their own."""
    rule = RULES.get(screen_id) if isinstance(screen_id, str) else None
    if not rule:
        return []
    return profile(state, assessment, now) if rule is profile else rule(state, assessment)
