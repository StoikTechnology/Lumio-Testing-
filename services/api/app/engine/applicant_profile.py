"""
APPLICANT PROFILE BUILDER (the only implementation — ported from the retired TypeScript engine/applicantProfile.ts).

Normalises raw journey state (what the customer typed) into one clean profile
the engines can assess, and produces an "inputs ledger" — every field with its
value, where it came from (Declared / Verified / Derived / Missing) and which
journey screen captured it.

Pass-through fields that are JS `undefined` (never set in the journey state)
are left out of the returned dicts rather than set to None, so later template
strings print "undefined" exactly like the TypeScript engine.
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any

from ._compat import UNDEFINED, defined, prop_str, pv
from .benchmarks import PERIODS
from .dates import as_date, get_month
from .finance import num
from .js import (
    capitalize_first,
    find,
    get,
    includes,
    js_entries,
    js_max,
    js_min,
    js_or,
    js_round,
    js_str,
    js_values,
    locale_en_au,
    nullish,
    to_fixed,
    truthy,
)
from .reference import ASSESSMENT, BUSINESS_PURPOSES, INCOME_TYPES, PURPOSES, is_asset_product, is_business_product, product_by_id

RENT_FREQ = {"Weekly": 52, "Fortnightly": 26, "Monthly": 12}

LIVING_LABEL = {
    "mortgage": "Mortgage", "owner": "Owner", "rent---agent": "Renting (agent)", "rent---private": "Renting (private)",
    "family": "Living with family", "boarding": "Boarding",
}
EMP_LABEL: dict[str, str] = ASSESSMENT["employmentLabels"]

_LIAB_LABEL = {"vehicle": "Vehicle loan", "creditcard": "Credit card", "personalloan": "Personal loan", "bnpl": "BNPL",
               "other": "Other liability"}


def _lookup(table: dict, key: Any) -> Any:
    return table.get(key) if isinstance(key, str) else None


def _values(obj: Any) -> list:
    """Object.values for a dict or array."""
    if isinstance(obj, list):
        return list(obj)
    if isinstance(obj, dict):
        return js_values(obj)
    return []


def _str(v: Any) -> str:
    return v if isinstance(v, str) else js_str(v)


def _months_of(e: Any) -> float:
    if not truthy(e):
        return 0
    return js_max(0, num(e.get("years"))) * 12 + js_min(11, js_max(0, num(e.get("months"))))


def _age_from(dob: Any, at: datetime) -> int | None:
    """Whole years old at `at` (a year counts once the birthday is reached). Also the Your profile age rule
    (app/validation/requirements.py) and the browser's utils/dates.ts ageOn."""
    if not truthy(dob):
        return None
    d = as_date(dob)
    if d is None:
        return None
    age = at.year - d.year
    m = get_month(at) - get_month(d)
    if m < 0 or (m == 0 and at.day < d.day):
        age -= 1
    return age


age_from = _age_from


def _months_until(date: Any, frm: datetime) -> int | None:
    if not truthy(date):
        return None
    d = as_date(date)
    if d is None:
        return None
    return (d.year - frm.year) * 12 + (get_month(d) - get_month(frm))


def financed_assets(state: dict):
    for category, group in js_entries(state.get("assetsData") or {}):
        if not truthy(get(state, "assets", category)):
            continue
        for item in _values(group.get("items") or {}):
            if item.get("financeEnabled"):
                yield category, item


def _collect_liabilities(state: dict) -> list[dict]:
    """Flatten liabilities (typed items + real estate links) into one list."""
    out: list[dict] = []
    for li in _values(js_or(state.get("realEstateLinks"), {})):
        out.append({
            "type": "homeloan", "label": "Home loan", "lender": js_or(li.get("lender"), "—"),
            "balance": num(li.get("currentBalance")), "limit": 0,
            "monthly": num(li.get("monthlyRepayment")), "rate": num(li.get("interestRate")),
            "consolidate": False,  # property debt cannot be consolidated into a PL
        })
    linked_trade_in = False
    for category, item in financed_assets(state):
        if category == "realestate":
            continue  # Property is already represented by realEstateLinks.
        balance, monthly = num(item.get("currentBalance")), num(item.get("monthlyRepayment"))
        if not (balance or monthly):
            continue
        linked_trade_in |= item.get("source") == "trade-in"
        typ = "vehicle" if category == "vehicles" else "other"
        out.append({
            "type": typ, "label": _LIAB_LABEL.get(typ, "Asset loan"), "lender": item.get("lender") or "—",
            "balance": balance, "limit": 0, "monthly": monthly, "rate": num(item.get("interestRate")),
            "consolidate": False,
        })
    for typ, data in js_entries(js_or(state.get("liabilitiesData"), {})):
        if typ == "homeloan":
            continue
        if not truthy(get(state, "liabilities", typ)):
            continue  # card switched off
        for it in _values(js_or(data.get("items"), {})):
            if linked_trade_in and it.get("source") == "trade-in":
                continue
            is_card = typ == "creditcard"
            if is_card:
                has_any = js_or(num(it.get("cardLimit")), num(it.get("currentBalance")))
            else:
                has_any = js_or(num(it.get("currentBalance")), num(it.get("monthlyRepayments")), num(it.get("amountBorrowed")))
            if not truthy(has_any):
                continue
            out.append({
                "type": typ,
                "label": "HECS-HELP debt" if it.get("source") == "hecs" else nullish(_LIAB_LABEL.get(typ), typ),
                "lender": js_or(it.get("lender"), "—"),
                "balance": num(it.get("currentBalance")),
                "limit": num(it.get("cardLimit")) if is_card else num(it.get("amountBorrowed")) if typ == "bnpl" else 0,
                "monthly": num(it.get("monthlyRepayments")),
                "rate": num(it.get("interestRate")),
                "consolidate": truthy(it.get("consolidate")),
            })
    return out


def _with_payslip_dates(p: Any) -> Any:
    """Payslip dates may arrive as strings (wire format) — normalise to datetime."""
    if not truthy(p.get("fields")):
        return p
    f = dict(p["fields"])
    for k in ("periodStart", "periodEnd", "payDate"):
        if k in f:
            f[k] = as_date(f[k])
    return {**p, "fields": f}


def _full_name(state: dict) -> str:
    """First, middle (when entered) and last name, as on their ID: "Jane Mary Smith"."""
    middle = _str(state.get("middleName")).strip() if truthy(state.get("middleName")) else ""
    first = _str(js_or(state.get("firstName"), ""))
    last = _str(js_or(state.get("lastName"), ""))
    if not middle:
        return f"{first} {last}".strip()  # exactly as before a middle name was asked for
    return " ".join(x for x in (first.strip(), middle, last.strip()) if x)


def build_applicant_profile(state: dict, now: datetime | None = None) -> dict:
    if now is None:
        now = datetime.now()
    prod = product_by_id(state.get("loanType"))
    is_asset = is_asset_product(prod["id"])
    is_business = is_business_product(prod["id"])
    is_personal = not is_asset  # personal loan or unsecured business loan
    is_couple = includes(["married", "defacto"], state.get("relationshipStatus"))

    # ── Loan ─────────────────────────────────────────────────────────────────
    lease = state.get("novatedLease") if prod["id"] == "novated" else None
    lease = lease if isinstance(lease, dict) else {}
    price = num(state.get("loanAmount"))
    deposit = 0 if is_personal or prod["id"] == "novated" else num(state.get("deposit"))
    if prod["id"] in ("bizvehicle", "equipment") and state.get("directorPropertyOwner") is False:
        deposit = js_round(price * 20) / 100
    amount = price if is_personal else js_max(0, price - deposit)
    term_months = js_or(num(state.get("loanTerm")), None)
    secured = is_asset or (prod["id"] == "personal" and state.get("securityType") == "secured")
    balloon_pct = 0
    if is_asset and is_business and state.get("financeStructure") not in ("finance_lease", "hire_purchase") and term_months is not None and 12 <= term_months <= 60:
        requested_balloon = num(state.get("balloonPct"))
        balloon_pct = max(0, min(requested_balloon, 30)) if math.isfinite(requested_balloon) else 0
    biz_purpose = find(BUSINESS_PURPOSES, lambda p: p["id"] == state.get("businessPurpose"))

    if prod["id"] == "personal":
        purpose = pv(state, "purpose")
        pp = find(PURPOSES, lambda p: p["id"] == state.get("purpose"))
        purpose_label = pp["title"] if pp is not None and pp.get("title") is not None else pv(state, "purpose")
    elif prod["id"] == "novated":
        purpose = "novated"
        purpose_label = "Salary package a vehicle"
    elif prod["id"] == "bizunsecured":
        purpose = pv(state, "businessPurpose")
        purpose_label = nullish(get(biz_purpose, "title"), "Business purpose")
    else:
        purpose = "asset"
        purpose_label = f"{prod['title']} purchase"

    if is_asset:
        vehicle = js_or(state.get("vehicle"), None) if truthy(state.get("vehicleFound")) else None
    elif secured:
        vehicle = js_or(state.get("securityVehicle"), None)
    else:
        vehicle = None

    loan = defined({
        "product": prod["id"],
        "productLabel": prod["title"],
        "novatedLease": lease if prod["id"] == "novated" else None,
        "noun": pv(prod, "noun"),
        "kind": prod["kind"],
        "isAsset": is_asset, "isBusiness": is_business,
        "matrixProduct": pv(prod, "matrixProduct"),
        "purpose": purpose,
        "purposeLabel": purpose_label,
        "price": price, "deposit": deposit, "amount": amount, "termMonths": term_months, "secured": secured,
        # Pledged Bitcoin or Ether (app/engine/collateral.py); priced as unsecured until a lender takes it.
        "digitalSecurity": True if state.get("securityType") == "digital" and prod["id"] in ("personal", "bizunsecured") else None,
        "securityAssetType": (pv(state, "securityAssetType") if prod["id"] == "personal" else pv(prod, "noun")) if secured else None,
        "vehicleCondition": pv(state, "vehicleCondition") if is_asset else None,
        "vehiclePowertrain": (
            state.get("vehiclePowertrain")
            if prod["id"] in ("car", "bizvehicle") and state.get("vehiclePowertrain") in ("ev", "phev", "combustion")
            else None
        ),
        "purchaseType": pv(state, "purchaseType") if is_asset else None,
        "financeStructure": state.get("financeStructure") if is_business and is_asset else None,
        "equipmentClass": pv(state, "equipmentClass") if prod["id"] in ("bizvehicle", "equipment") else None,
        "gstOnPurchase": state.get("gstOnPurchase") is not False if is_business and is_asset else False,
        "vehicle": vehicle,
        "balloonPct": balloon_pct,
        "balloon": amount * balloon_pct / 100,
        "lvr": amount / price if is_asset and price > 0 else None,
    })

    # ── Applicant ────────────────────────────────────────────────────────────
    addresses = js_or(state.get("addresses"), [])
    a0 = addresses[0] if addresses else None
    months_at_address = (_months_of(a0) if truthy(a0) and (a0.get("years") != "" or a0.get("months") != "") else None)
    address_history_months = 0
    for a in addresses:
        address_history_months = address_history_months + _months_of(a)

    joint = state.get("joint")
    living = pv(state, "livingStatus")
    living_label = nullish(_lookup(LIVING_LABEL, living), living)
    applicant = defined({
        "name": _full_name(state),
        "firstName": js_or(state.get("firstName"), ""),
        # Only when entered (no key otherwise, so a profile without one is unchanged).
        "middleName": _str(state["middleName"]).strip() if truthy(state.get("middleName")) and _str(state["middleName"]).strip() else UNDEFINED,
        "lastName": js_or(state.get("lastName"), ""),
        "email": js_or(state.get("email"), ""),
        "age": _age_from(state.get("dob"), now),
        "residency": pv(state, "residency"),
        "visaMonthsRemaining": _months_until(state.get("visaExpiry"), now) if state.get("residency") == "visa" else None,
        "relationship": pv(state, "relationshipStatus"),
        "isCouple": is_couple,
        "jointApplicant": truthy(state.get("jointApplicant")),
        "joint": {
            "name": js_or(get(joint, "name"), ""),
            "status": js_or(get(joint, "invite", "status"), "invited" if truthy(get(joint, "token")) else "not_sent"),
            "progress": js_or(get(joint, "invite", "progress"), 0),
        } if truthy(state.get("jointApplicant")) else None,
        "dependants": num(state.get("dependants")),
        "livingStatus": living,
        "livingLabel": living_label,
        "monthsAtAddress": months_at_address,
        "addressHistoryMonths": address_history_months,
    })

    # ── Employment ───────────────────────────────────────────────────────────
    emp_types = [t for t in js_or(state.get("employmentTypes"), []) if truthy(t)]
    primary_type = nullish(find(emp_types, lambda t: t != "not-employed"), js_or(emp_types[0] if emp_types else None, None))
    current = nullish(get(state, "empHistory", primary_type, 0), None) if truthy(primary_type) else None

    def trimmed(v: Any) -> Any:
        return js_or(v.strip() if isinstance(v, str) else v, None)

    history_months = 0
    if truthy(primary_type):
        for e in js_or(get(state, "empHistory", primary_type), []):
            history_months = history_months + _months_of(e)
    employment = {
        "types": emp_types,
        "primaryType": primary_type,
        "employer": trimmed(get(current, "employer")),
        "role": trimmed(get(current, "role")),
        "currentTenureMonths": (_months_of(current)
                                if truthy(current) and (current.get("years") != "" or current.get("months") != "") else None),
        "historyMonths": history_months,
    }

    # ── Income (declared) ────────────────────────────────────────────────────
    entries = []
    for typ in js_or(state.get("incomeTypes"), []):
        e = js_or(get(state, "incomeEntries", typ), {})
        freq = _str(js_or(e.get("frequency"), "annually")).lower()
        amt = num(e.get("amount"))
        it = find(INCOME_TYPES, lambda t, typ=typ: t["id"] == typ)
        entries.append({
            "type": typ,
            "label": nullish(get(it, "label"), typ),
            "amount": amt,
            "frequency": freq,
            "annual": amt * nullish(PERIODS.get(freq), 1),
        })
    declared_annual = 0
    for e in entries:
        declared_annual = declared_annual + e["annual"]

    # ── Liabilities ──────────────────────────────────────────────────────────
    liabilities = _collect_liabilities(state)

    # ── Expenses ─────────────────────────────────────────────────────────────
    total_exp = 0
    for b in _values(js_or(state.get("expenses"), {})):
        total_exp = total_exp + num(b)
    # Partner's income helps with living costs (personal loans): split household
    # expenses by income, applicant share never below 50% (house rule).
    pt = js_or(state.get("partner"), {})
    if is_couple and truthy(state.get("partnerSupport")):
        partner_annual = num(pt.get("income")) * nullish(PERIODS.get(_str(js_or(pt.get("frequency"), "annually")).lower()), 1)
    else:
        partner_annual = 0
    partner_share = (js_max(50, js_min(100, js_round((declared_annual / (declared_annual + partner_annual)) * 100)))
                     if partner_annual > 0 and declared_annual > 0 else None)
    share_pct = num(state.get("sharedPct")) if truthy(state.get("sharedExpenses")) else nullish(partner_share, 100)
    is_renter = includes(["rent---agent", "rent---private", "boarding"], state.get("livingStatus"))
    # Sole renter → declared amount. Shared lease → full rent ÷ people on lease.
    r = js_or(state.get("rent"), {})
    if r.get("sole") == "no":
        rent_amt = num(r.get("fullAmount")) / js_max(1, js_or(num(r.get("leaseCount")), 2))
    else:
        rent_amt = num(r.get("amount"))
    rent_monthly = rent_amt * nullish(_lookup(RENT_FREQ, r.get("frequency")), 12) / 12 if is_renter and truthy(rent_amt) else 0
    if truthy(state.get("sharedExpenses")):
        share_basis = "declared"
    elif truthy(partner_share):
        share_basis = "partner income"
    else:
        share_basis = "sole"
    expenses = {
        "declaredMonthly": js_round(total_exp * share_pct / 100),
        "householdMonthly": total_exp,
        "sharePct": share_pct,
        "shareBasis": share_basis,
        "partner": {"name": " ".join(_str(x) for x in [pt.get("firstName"), pt.get("lastName")] if truthy(x)),
                    "annual": partner_annual} if partner_annual > 0 else None,
        "rentMonthly": js_round(rent_monthly),
        "isRenter": is_renter,
    }

    payslips = js_or(state.get("payslips"), [])
    return {
        "loan": loan, "applicant": applicant, "employment": employment,
        "address": js_or(get(a0, "address"), ""),
        "addressParts": js_or(get(a0, "parts"), None),
        "income": {"entries": entries, "declaredAnnual": declared_annual},
        "liabilities": liabilities,
        "expenses": expenses,
        "documents": {
            "payslips": [_with_payslip_dates(p) for p in payslips if p.get("status") == "extracted"],
            "payslipsPending": [p for p in payslips if p.get("status") != "extracted"],
            "uploaded": js_or(state.get("uploadedDocs"), {}),
        },
        "bank": {"connected": truthy(state.get("bankConnected")),
                 "conduct": js_or(state.get("bankConduct"), "clean") if truthy(state.get("bankConnected")) else None},
        "bureau": {"score": js_or(num(state.get("bureauScore")), None), "source": "simulated"},
    }


# ── Inputs ledger for the console ────────────────────────────────────────────
D, V, X, M, S = "Declared", "Verified", "Derived", "Missing", "Simulated"

_RESIDENCY = {"citizen": "Australian citizen", "pr": "Permanent resident", "visa": "Visa holder"}
_DIRECTOR_STATUS = {"not_started": "Not started", "not_sent": "Not invited", "invited": "Link sent", "opened": "Opened",
                    "in_progress": "In progress", "completed": "Completed"}


def _aud(n: Any) -> str:
    """'$' + Math.round(n).toLocaleString('en-AU') (no special minus sign)."""
    r = js_round(n) if n is not None else math.nan  # PARITY NOTE: undefined -> NaN -> "$NaN"
    return "$" + locale_en_au(r)


def _val(v: Any, fmt: Any = None) -> Any:
    if v is None or v is UNDEFINED or v == "":
        return None
    return fmt(v) if fmt else v


def _row(label: str, value: Any, source: str, screen: Any, note: Any = None) -> dict:
    return {"label": label, "value": "—" if value is None else value, "source": M if value is None else source,
            "screen": screen, "note": note}


def _ym(v: Any) -> str:
    return f"{js_str(math.floor(v / 12))}y {js_str(math.fmod(v, 12))}m"


def build_inputs_ledger(profile: dict, income: Any, assumptions: list | None = None, biz: dict | None = None) -> list[dict]:
    assumptions = assumptions or []
    loan, a, e, inc, liabilities, expenses, bank, bureau = (
        profile["loan"], profile["applicant"], profile["employment"], profile["income"], profile["liabilities"],
        profile["expenses"], profile["bank"], profile["bureau"],
    )
    row, val, aud = _row, _val, _aud

    loan_rows = [
        row("Product", loan.get("productLabel"), D, "product"),
        row("Purpose", loan.get("purposeLabel"), D, "loandetails"),
        row("Purchase price" if truthy(loan.get("isAsset")) else "Loan amount", aud(loan.get("price")), D, "loandetails"),
    ]
    if truthy(loan.get("isAsset")):
        eq = f" · {js_str(loan['equipmentClass'])} class" if truthy(loan.get("equipmentClass")) else ""
        loan_rows += [
            row("Deposit", aud(loan.get("deposit")), D, "loandetails"),
            row("Amount financed", aud(loan.get("amount")), X, "loandetails"),
            row(capitalize_first(loan["noun"]), f"{prop_str(loan, 'vehicleCondition')} · {prop_str(loan, 'purchaseType')}{eq}", D, "loandetails"),
            row("Balloon", f"{js_str(loan['balloonPct'])}% ({aud(loan.get('balloon'))})" if truthy(loan.get("balloonPct")) else "None",
                D, "loandetails"),
            row("LVR", val(loan.get("lvr"), lambda v: f"{js_str(js_round(v * 100))}%"), X, "loandetails"),
        ]
    loan_rows += [
        row("Term", val(loan.get("termMonths"), lambda v: f"{js_str(v)} months"), D, "loandetails"),
        row("Security", "Digital currency (Bitcoin or Ether)" if truthy(loan.get("digitalSecurity"))
            else f"Secured · {prop_str(loan, 'securityAssetType')}" if truthy(loan.get("secured")) else "Unsecured", D, "loandetails"),
    ]

    app_rows = [
        row("Name", val(a.get("name")), D, "profile"),
        row("Age", val(a.get("age"), lambda v: f"{js_str(v)} yrs"), X, "profile", "From date of birth"),
        row("Residency", _lookup(_RESIDENCY, a.get("residency")), D, "profile"),
    ]
    if a.get("residency") == "visa":
        app_rows.append(row("Visa remaining", val(a.get("visaMonthsRemaining"), lambda v: f"{js_str(v)} months"), X, "profile"))
    rel = a.get("relationship")
    app_rows += [
        row("Relationship", capitalize_first(rel) if truthy(rel) else None, D, "profile"),
        row("Dependants", js_str(a.get("dependants")) if "dependants" in a else "undefined", D, "profile"),
        row("Living situation", a.get("livingLabel"), D, "profile"),
        row("Time at address", val(a.get("monthsAtAddress"), _ym), D, "profile"),
    ]
    partner = expenses.get("partner")
    if truthy(partner):
        app_rows.append(row("Partner's income (shares costs)", f"{aud(partner.get('annual'))} p.a.", D, "profile",
                            f"{js_str(js_or(partner.get('name'), 'Partner'))} · not a borrower · your share of living costs "
                            f"{js_str(expenses.get('sharePct'))}%"))
    joint = a.get("joint")
    if truthy(joint):
        st = joint.get("status")
        labels = {"not_sent": "link not sent", "invited": "link sent", "opened": "opened",
                  "in_progress": f"in progress {js_str(joint.get('progress'))}%", "completed": "completed"}
        app_rows.append(row("Joint applicant", f"{js_str(js_or(joint.get('name'), '—'))} · {js_str(nullish(_lookup(labels, st), st))}",
                            V if st == "completed" else D, "profile", "Private profile — status only"))

    emp_rows = [
        row("Employment type", js_or(", ".join(_str(nullish(_lookup(EMP_LABEL, t), t)) for t in e["types"]), None), D, "profile"),
        row("Current employer", val(e.get("employer")), D, "profile"),
        row("Tenure (current)", val(e.get("currentTenureMonths"), _ym), D, "profile"),
    ]

    inc_rows = [
        row(en["label"], f"{aud(en['amount'])} {js_str(en['frequency'])}" if truthy(en.get("amount")) else None, D, "income",
            f"= {aud(en['annual'])} p.a." if truthy(en.get("amount")) else None)
        for en in inc["entries"]
    ]
    inc_rows.append(row("Declared total", f"{aud(inc['declaredAnnual'])} p.a." if truthy(inc.get("declaredAnnual")) else None, X, "income"))
    if truthy(get(income, "payslipAnnual")):
        inc_rows += [
            row("Payslip gross (annualised)", f"{aud(income['payslipAnnual'])} p.a.", V, "documentsupload", income.get("payslipBasis")),
            row("Income used for assessment", f"{aud(income.get('assessedAnnual'))} p.a.", X, "documentsupload", income.get("basisNote")),
        ]
    else:
        inc_rows.append(row("Payslip verification", None, V, "documentsupload", "Upload payslips to verify"))

    if liabilities:
        liab_rows = [
            row(f"{js_str(li.get('label'))} · {js_str(li.get('lender'))}",
                f"Limit {aud(li.get('limit'))} · bal {aud(li.get('balance'))}" if li.get("type") == "creditcard"
                else f"{aud(li.get('balance'))} · {aud(li.get('monthly'))}/mo",
                D, "liabilities", "To be consolidated (paid out)" if truthy(li.get("consolidate")) else None)
            for li in liabilities
        ]
    else:
        liab_rows = [row("Liabilities", "None declared", D, "liabilities")]

    exp_rows = [
        row("Declared living (your share)", f"{aud(expenses.get('declaredMonthly'))}/mo", D, "expenses",
            f"{js_str(expenses['sharePct'])}% of {aud(expenses.get('householdMonthly'))}" if expenses["sharePct"] < 100 else None),
    ]
    if truthy(expenses.get("isRenter")):
        exp_rows.append(row("Rent", f"{aud(expenses['rentMonthly'])}/mo" if truthy(expenses.get("rentMonthly")) else None, D, "expenses"))

    connected = truthy(bank.get("connected"))
    groups: list[dict] = [
        {"id": "loan", "title": "Loan request", "rows": loan_rows},
        {"id": "applicant", "title": "Applicant", "rows": app_rows},
        {"id": "employment", "title": "Employment", "rows": emp_rows},
        {"id": "income", "title": "Income", "rows": inc_rows},
        {"id": "liabilities", "title": "Liabilities", "rows": liab_rows},
        {"id": "expenses", "title": "Living expenses", "rows": exp_rows},
        {"id": "external", "title": "External data", "rows": [
            row("Credit score", val(bureau.get("score")), S, None, "Bureau not connected — set in console"),
            row("Bank statements", f"Connected · conduct {prop_str(bank, 'conduct')}" if connected else None, V if connected else M,
                "connectbanks"),
        ]},
    ]

    if biz is not None:
        # Commercial: business groups replace the personal ones. Directors appear as
        # STATUS ONLY — their personal details stay in their private portals.
        keep = [g for g in groups if g["id"] in ("loan", "external")]
        f = biz["financials"]

        def mo(m: Any) -> Any:
            return None if m is None else _ym(m)

        looked = truthy(biz.get("lookedUp"))
        if truthy(biz.get("gstRegistered")):
            gst = f"Registered · {js_str(mo(biz.get('gstMonths')))}"
        else:
            gst = "Not registered" if looked else None
        size_parts = [x for x in [js_and_str(biz.get("employees"), lambda v: f"{js_str(v)} staff"), biz.get("turnoverBand")] if truthy(x)]
        biz_rows = [
            row("Entity", val(biz.get("entityName")), V if looked else D, "business", biz.get("lookupSource") if looked else None),
            row("ABN", val(biz.get("abn")), V if looked else D, "business", js_or(biz.get("abnStatus"), None)),
            row("Structure", val(biz.get("structure")), D, "business"),
            row("ABN age", mo(biz.get("abnMonths")), X, "business"),
            row("GST", gst, V if looked else D, "business"),
            row("Industry", val(biz.get("industry")), D, "business"),
            row("Size", js_or(" · ".join(_str(x) for x in size_parts), None), D, "business"),
            row("Address", val(biz.get("address")), D, "business",
                f"Premises: {js_str(biz['premises'])}" if truthy(biz.get("premises")) else None),
        ]
        if truthy(biz.get("purposeLabel")) and profile["loan"].get("product") == "bizunsecured":
            biz_rows.append(row("Purpose", biz["purposeLabel"], D, "loandetails"))

        directors = biz["directors"]
        if directors:
            dir_rows = []
            for d in directors:
                st = d.get("status")
                prog = f" {js_str(d['progress'])}%" if st == "in_progress" and truthy(d.get("progress")) else ""
                dir_rows.append(row(
                    f"{js_str(js_or(d.get('name'), 'Unnamed'))} · {prop_str(d, 'role')}{' · guarantor' if truthy(d.get('guarantor')) else ''}",
                    f"{js_str(nullish(_lookup(_DIRECTOR_STATUS, st), st))}{prog}",
                    V if st == "completed" else D, "directors",
                    f"{prop_str(d, 'shareholding')}% shareholding{' · homeowner' if truthy(get(d, 'summary', 'homeowner')) else ''}"))
        else:
            dir_rows = [row("Directors", None, D, "directors", "Add directors and send secure links")]

        if truthy(f.get("provided")):
            bas = f.get("basLodged")
            fin_rows = [
                row("Turnover (last FY)", aud(f.get("turnover")), D, "financials"),
                row("Net profit before tax", aud(f.get("netProfit")), D, "financials"),
                row("Add-backs", aud(f["depreciation"] + f["interestPaid"] + f["addbacks"]), D, "financials",
                    "Depreciation + interest + one-offs"),
                row("EBITDA", aud(f.get("ebitda")), X, "financials",
                    f"{to_fixed(f['margin'] * 100, 1)}% margin" if f.get("margin") is not None else None),
                row("BAS lodged", None if bas is None else ("Up to date" if truthy(bas) else "Behind"), D, "financials"),
                row("ATO debt", f"{aud(f['atoDebt'])}{' · on plan' if truthy(f.get('atoPlan')) else ' · no plan'}"
                    if truthy(f.get("atoDebt")) else "None", D, "financials"),
            ]
        else:
            fin_rows = [row("Financials", None, D, "financials", "Not provided — low/lite doc or pending")]

        bal_rows = [row(x.get("label"), aud(x.get("value")), D, "businessal", js_or(x.get("description"), None)) for x in biz["assets"]]
        bal_rows += [
            row(js_str(li.get("label")) + (f" · {js_str(li['lender'])}" if truthy(li.get("lender")) else ""),
                f"{aud(li.get('balance'))} · {aud(li.get('monthly'))}/mo", D, "businessal",
                "To be refinanced" if truthy(li.get("refinance")) else None)
            for li in biz["liabilities"]
        ]
        bal_rows += [
            row("Net position", aud(biz.get("netPosition")), X, "businessal"),
            row("Existing business debt service", f"{aud(biz.get('existingMonthly'))}/mo", X, "businessal"),
        ]

        groups = [
            keep[0],
            {"id": "business", "title": "Business", "rows": biz_rows},
            {"id": "directors", "title": "Directors & guarantors (status only)", "rows": dir_rows},
            {"id": "financials", "title": "Business financials", "rows": fin_rows},
            {"id": "bal", "title": "Business assets & liabilities", "rows": bal_rows},
            keep[1],
        ]

    if assumptions:
        groups.append({
            "id": "assumed", "title": "Assumed for the lender matrix",
            "rows": [{"label": x.get("field"), "value": js_str(x.get("value")) if "value" in x else "undefined", "source": "Assumed",
                      "screen": None, "note": x.get("why")} for x in assumptions],
        })
    return groups


def js_and_str(v: Any, fmt: Any) -> Any:
    """`v && fmt(v)`"""
    return fmt(v) if truthy(v) else v
