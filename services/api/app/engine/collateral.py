"""
Digital currency as security: valuation, borrowing limit, LVR, and the margin call and sale points.

Pure Python with no database, network or clock of its own, so the API and the in-browser demo give
the same answer. Policy: contracts/reference-data/digital-collateral.json (credit signs off on it).

The collateral record (sealed on the application, app/services/collateral.py) is a plain dict:

    {"connections": [{"id": "c_…", "provider": "kraken", "method": "api_key", "status": "connected",
                      "verified": True, "readAt": "…",
                      "ownership": {"status": "matched", "holderName": "…"},   # is the account in the applicant's name?
                      "holdings": [
                         {"id": "h_…", "asset": "BTC", "quantity": 1.2, "available": 1.2,
                          "priceAud": 165000.0, "pricedAt": "…"}]}],
     "pledges": {"h_…": 0.8},                       # holding id → quantity pledged
     "declaration": {"accepted": True, "at": "…"} | None}

Holdings only ever come from a provider (or from staff checking a statement): the browser can choose
what to pledge, never what is held.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.engine.reference import _load

POLICY: dict[str, Any] = _load("digital-collateral.json")
ASSETS: dict[str, dict[str, Any]] = {a["code"]: a for a in POLICY["assets"]}
PROVIDERS: dict[str, dict[str, Any]] = {p["id"]: p for p in POLICY["providers"]}
_ALIASES: dict[str, str] = {alias.upper(): a["code"] for a in POLICY["assets"] for alias in [a["code"], *a.get("aliases", [])]}

OWNERSHIP: dict[str, dict[str, Any]] = POLICY["ownership"]["statuses"]

PRODUCT_KIND = {"personal": "personal", "bizunsecured": "commercial-unsecured"}
STATUSES = ("not_offered", "below_minimum", "connect", "prove", "no_eligible", "pledge", "short", "declare", "ready")


def asset_code(raw: str) -> str:
    """A provider's symbol in Lumio's terms: XXBT, XBT, XBT.F → BTC; XETH → ETH; others upper-cased.
    Staked or locked variants (ETH2, ETH2.S, .S, .M, .B) keep their suffix: they can't be moved."""
    s = str(raw or "").strip().upper()
    return _ALIASES.get(s, s)


def product_kind(loan_type: Any) -> str | None:
    """'personal' or 'commercial-unsecured' for the products that offer digital currency security."""
    return PRODUCT_KIND.get(str(loan_type or ""))


def minimum_loan(loan_type: Any) -> float | None:
    kind = product_kind(loan_type)
    return float(POLICY["products"][kind]["minimumLoan"]) if kind else None


def _money(x: float) -> float:
    return round(x + 0.0, 2)


def _qty(asset: str, x: float) -> float:
    return round(x + 0.0, 8)


def ownership_status(c: dict[str, Any]) -> str:
    """Whether the account is in the applicant's name (POLICY ownership statuses). A connection with no
    check recorded needs proof: nothing secures a loan until we know whose it is."""
    status = str((c.get("ownership") or {}).get("status") or "proof_needed")
    return status if status in OWNERSHIP else "proof_needed"


def holdings(record: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Every holding across connections, with what it is and whether it can secure the loan."""
    out: list[dict[str, Any]] = []
    for c in (record or {}).get("connections") or []:
        provider = PROVIDERS.get(c.get("provider"), {})
        transfer = provider.get("transfer", "no")
        own = ownership_status(c)
        for h in c.get("holdings") or []:
            a = ASSETS.get(h["asset"])
            reason = None
            if a is None or not a.get("eligible"):
                reason = a["reason"] if a else "Only Bitcoin and Ether can secure a loan for now."
            elif transfer == "no":
                reason = POLICY["transferNotes"]["no"]
            elif not c.get("verified"):
                reason = "We're still checking this statement."
            elif not OWNERSHIP[own]["pledgeable"]:
                reason = OWNERSHIP[own]["reason"]
            elif float(h.get("available") or 0) <= 0:
                reason = "None of it is available: it's staked, locked or on hold."
            out.append({
                **h,
                "assetName": a["name"] if a else h["asset"],
                "connectionId": c["id"],
                "provider": c.get("provider"),
                "providerName": provider.get("name", c.get("provider")),
                "transfer": transfer,
                "verified": bool(c.get("verified")),
                "ownership": own,
                "valueAud": _money(float(h.get("quantity") or 0) * float(h.get("priceAud") or 0)),
                "pledgeable": reason is None,
                "reason": reason,
            })
    return out


def clean_pledges(record: dict[str, Any] | None, pledges: dict[str, Any]) -> dict[str, float]:
    """The pledges that make sense: known, pledgeable holdings, between 0 and what's available."""
    allowed = {h["id"]: h for h in holdings(record) if h["pledgeable"]}
    out: dict[str, float] = {}
    for hid, q in (pledges or {}).items():
        h = allowed.get(hid)
        try:
            qty = float(q)
        except (TypeError, ValueError):
            continue
        if h is None or qty <= 0:
            continue
        out[hid] = _qty(h["asset"], min(qty, float(h["available"])))
    return out


def suggest(record: dict[str, Any] | None, loan_amount: float) -> dict[str, float]:
    """The least currency that covers the loan: highest LVR first, then the largest holding."""
    need = max(float(loan_amount or 0), 0.0)
    out: dict[str, float] = {}
    options = sorted(
        (h for h in holdings(record) if h["pledgeable"] and float(h.get("priceAud") or 0) > 0),
        key=lambda h: (-ASSETS[h["asset"]]["maxLvr"], -h["valueAud"], h["id"]),
    )
    for h in options:
        if need <= 0:
            break
        per_unit = float(h["priceAud"]) * ASSETS[h["asset"]]["maxLvr"]
        qty = min(float(h["available"]), need / per_unit)
        # round up to the asset's smallest step shown (8 places) so rounding never leaves a shortfall
        qty = min(float(h["available"]), _qty(h["asset"], qty + 0.000000005))
        out[h["id"]] = qty
        need -= qty * per_unit
    return out


def evaluate(record: dict[str, Any] | None, loan_type: Any, loan_amount: Any, now: datetime | None = None) -> dict[str, Any]:
    """The customer's digital currency security against their loan amount (CollateralValuation)."""
    kind = product_kind(loan_type)
    loan = max(float(loan_amount or 0), 0.0)
    rec = record or {}
    all_holdings = holdings(rec)
    pledges = clean_pledges(rec, rec.get("pledges") or {})
    by_id = {h["id"]: h for h in all_holdings}
    lines = []
    for hid, qty in pledges.items():
        h = by_id[hid]
        a = ASSETS[h["asset"]]
        value = qty * float(h["priceAud"])
        lines.append({
            "holdingId": hid, "asset": h["asset"], "assetName": a["name"], "provider": h["providerName"],
            "quantity": qty, "priceAud": float(h["priceAud"]), "pricedAt": h.get("pricedAt"),
            "valueAud": _money(value), "maxLvr": a["maxLvr"], "limitAud": _money(value * a["maxLvr"]),
            "marginCallLvr": a["marginCallLvr"], "saleLvr": a["saleLvr"], "ownership": h["ownership"],
        })
    pledged = sum(line["quantity"] * line["priceAud"] for line in lines)
    limit = sum(line["quantity"] * line["priceAud"] * line["maxLvr"] for line in lines)
    weighted = (lambda k: sum(line["quantity"] * line["priceAud"] * line[k] for line in lines) / pledged) if pledged > 0 else (lambda k: None)
    max_lvr, mc_lvr, sale_lvr = weighted("maxLvr"), weighted("marginCallLvr"), weighted("saleLvr")

    def trigger(at_lvr: float | None) -> dict[str, Any] | None:
        if at_lvr is None or loan <= 0 or pledged <= 0:
            return None
        drop = max(0.0, 1 - loan / (pledged * at_lvr))
        return {
            "lvr": round(at_lvr, 4),
            "dropPct": round(drop * 100, 1),
            "valueAud": _money(loan / at_lvr),
            "prices": {line["asset"]: _money(line["priceAud"] * (1 - drop)) for line in lines},
        }

    priced = sorted(line["pricedAt"] for line in lines if line.get("pricedAt"))
    stale = False
    if priced and now is not None:
        oldest = datetime.fromisoformat(priced[0].replace("Z", "+00:00"))
        stale = (now - oldest).total_seconds() > POLICY["valuation"]["staleAfterMinutes"] * 60
    minimum = minimum_loan(loan_type)
    declared = bool((rec.get("declaration") or {}).get("accepted"))
    shortfall = max(0.0, loan - limit)

    if kind is None:
        status = "not_offered"
    elif loan < (minimum or 0):
        status = "below_minimum"
    elif not rec.get("connections"):
        status = "connect"
    elif not any(h["pledgeable"] for h in all_holdings):
        # Eligible currency that only needs proof of whose account it is: ask for that, not "nothing eligible".
        provable = any(h["ownership"] in ("proof_needed", "rejected") and h["reason"] == OWNERSHIP[h["ownership"]]["reason"] for h in all_holdings)
        status = "prove" if provable else "no_eligible"
    elif not lines:
        status = "pledge"
    elif shortfall > 0.005:
        status = "short"
    elif not declared:
        status = "declare"
    else:
        status = "ready"

    return {
        "status": status,
        "minimumLoan": minimum,
        "loanAmount": _money(loan),
        "lines": lines,
        "pledgedValueAud": _money(pledged),
        "borrowingLimitAud": _money(limit),
        "shortfallAud": _money(shortfall),
        # what the customer would need to add, in currency value, at the best LVR they hold
        "moreValueNeededAud": _money(shortfall / (max_lvr or _best_lvr(all_holdings))) if shortfall > 0.005 else 0.0,
        "lvr": round(loan / pledged, 4) if pledged > 0 and loan > 0 else None,
        "maxLvr": round(max_lvr, 4) if max_lvr is not None else None,
        "marginCall": trigger(mc_lvr),
        "sale": trigger(sale_lvr),
        "pricedAt": priced[0] if priced else None,
        "stale": stale,
        "declarationAccepted": declared,
        # Pledged currency whose account name our team hasn't confirmed yet (it counts, and is flagged).
        "ownershipPending": any(not OWNERSHIP[line["ownership"]]["confirmed"] for line in lines),
    }


def _best_lvr(all_holdings: list[dict[str, Any]]) -> float:
    lvrs = [ASSETS[h["asset"]]["maxLvr"] for h in all_holdings if h["pledgeable"]]
    return max(lvrs) if lvrs else max(a["maxLvr"] for a in ASSETS.values() if a.get("eligible"))


def summary(record: dict[str, Any] | None, loan_type: Any, loan_amount: Any) -> dict[str, Any]:
    """What the journey state carries (hardening, journey_core.harden_finish): no clock, so it's cacheable."""
    v = evaluate(record, loan_type, loan_amount)
    rec = record or {}
    return {
        "status": v["status"],
        "pledgedValueAud": v["pledgedValueAud"],
        "borrowingLimitAud": v["borrowingLimitAud"],
        "lvr": v["lvr"],
        "assets": sorted({line["asset"] for line in v["lines"]}),
        "lines": [{k: line[k] for k in ("asset", "quantity", "priceAud", "pricedAt", "valueAud", "maxLvr", "provider", "ownership")} for line in v["lines"]],
        "marginCall": v["marginCall"],
        "sale": v["sale"],
        "declarationAccepted": v["declarationAccepted"],
        "ownershipPending": v["ownershipPending"],
        "maxLvr": v["maxLvr"],
        "loanAmount": v["loanAmount"],
        "sources": [
            {"provider": c.get("provider"), "providerName": PROVIDERS.get(c.get("provider"), {}).get("name", c.get("provider")),
             "method": c.get("method"), "verified": bool(c.get("verified")),
             "transfer": PROVIDERS.get(c.get("provider"), {}).get("transfer"), "readAt": c.get("readAt"),
             "ownership": ownership_status(c), "holderName": (c.get("ownership") or {}).get("holderName")}
            for c in rec.get("connections") or []
        ],
    }
