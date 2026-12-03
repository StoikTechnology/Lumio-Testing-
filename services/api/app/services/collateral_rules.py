"""Digital currency security: the request checks, the simulated provider and the response, with no
database or network (app/services/collateral.py persists the record and reads real providers through
app/integrations/wallets; the in-browser demo uses this module and the simulated provider directly).

Secrets: an API key and secret, or a sign in token, are used once to read balances and then dropped.
Only a short hint of the key ("…AB12") is kept, so staff can tell which key was used."""

from __future__ import annotations

import hashlib
import re
import secrets
import unicodedata
from datetime import datetime
from typing import Any

from app.core.errors import ApiError
from app.engine import collateral

MAX_CONNECTIONS = 8
BTC_ADDRESS = re.compile(r"^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$")
ETH_ADDRESS = re.compile(r"^0x[0-9a-fA-F]{40}$")


def check_can_change(app_status: str) -> None:
    if app_status == "withdrawn":
        raise ApiError(409, "application_locked", "This application has been withdrawn, so you can't change its security.")
    if app_status == "submitted":
        raise ApiError(409, "application_submitted", "Your application has been sent, so your security can't be changed here. Talk to your broker if something has changed.")


def provider(provider_id: str) -> dict[str, Any]:
    p = collateral.PROVIDERS.get(provider_id)
    if p is None:
        raise ApiError(422, "unknown_provider", "Choose where your digital currency is held, then try again.", {"field": "provider"})
    return p


def check_connect(record: dict[str, Any] | None, p: dict[str, Any], body: dict[str, Any]) -> dict[str, str]:
    """The fields this provider needs, trimmed. Raises with customer copy when something is missing."""
    if len((record or {}).get("connections") or []) >= MAX_CONNECTIONS:
        raise ApiError(422, "too_many_connections", f"You can connect up to {MAX_CONNECTIONS} accounts. Remove one, then try again.")
    out: dict[str, str] = {}
    for f in p.get("fields") or []:
        v = str(body.get(f) or "").strip()
        if not v:
            label = (p.get("fieldLabels") or {}).get(f, f)
            raise ApiError(422, "field_required", f"Enter your {label}, then try again.", {"field": f})
        if f in ("apiKey", "apiSecret") and (len(v) < 8 or len(v) > 512 or any(ch.isspace() for ch in v)):
            label = (p.get("fieldLabels") or {}).get(f, f)
            raise ApiError(422, "invalid_key", f"That {label} doesn't look right. Copy it again from {p['name']} and paste the whole thing.", {"field": f})
        out[f] = v
    if p["method"] == "address":
        out["network"] = address_network(out["address"])
    if p["method"] == "statement" and not str(body.get("documentId") or "").strip():
        raise ApiError(422, "statement_required", "Upload your statement, then try again.", {"field": "documentId"})
    return out


def address_network(address: str) -> str:
    if BTC_ADDRESS.match(address):
        return "bitcoin"
    if ETH_ADDRESS.match(address):
        return "ethereum"
    raise ApiError(422, "invalid_address", "That isn't a Bitcoin or Ethereum address we recognise. Copy a receiving address from your wallet and try again.", {"field": "address"})


# ── is the account in the applicant's name? ──────────────────────────────────
TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "prof", "sir"}
ENTITY_WORDS = {"pty", "ltd", "limited", "proprietary", "the", "trustee", "trustees", "for", "atf", "as", "trust", "co", "company", "inc"}


def name_tokens(v: Any) -> list[str]:
    """Lower case letters only, accents dropped, titles removed: "Dr Zoë O'Neil" → ["zoe", "oneil"]."""
    s = unicodedata.normalize("NFKD", str(v or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).casefold()
    s = re.sub(r"['’`]", "", s)
    return [t for t in re.sub(r"[^a-z]+", " ", s).split() if t not in TITLES]


def applicant_names(state: dict[str, Any] | None) -> dict[str, Any]:
    """The names an account may be held in: the applicant, and for a business loan the business."""
    st = state or {}
    b = st.get("business") if isinstance(st.get("business"), dict) else {}
    entities = [b.get("entityName"), b.get("tradingName"), b.get("trustName"), *(b.get("businessNames") or [])]
    return {
        "first": name_tokens(st.get("firstName")),
        "last": name_tokens(st.get("lastName")),
        "display": " ".join(x for x in (str(st.get("firstName") or "").strip(), str(st.get("lastName") or "").strip()) if x),
        "entities": [e for e in ({t for t in name_tokens(x) if t not in ENTITY_WORDS} for x in entities if x) if e],
    }


def names_match(holder: Any, names: dict[str, Any]) -> bool:
    """The account holder is the applicant: every part of their last name, and their first name (or its
    initial), appear in the holder's name; middle names are ignored. Or, for a business loan, the holder
    is the business (ignoring Pty Ltd, ATF and the like)."""
    h = name_tokens(holder)
    if not h:
        return False
    first, last = names["first"], names["last"]
    if first and last and all(t in h for t in last):
        rest = [t for t in h if t not in last]
        if first[0] in rest or first[0][0] in [t for t in rest if len(t) == 1]:
            return True
    company = {t for t in h if t not in ENTITY_WORDS}
    return bool(company) and any(company == e for e in names["entities"])


def ownership_for(p: dict[str, Any], holder_name: str | None, names: dict[str, Any]) -> dict[str, Any]:
    """The first ownership check when an account connects (engine OWNERSHIP statuses)."""
    how = p.get("ownership") or "proof"
    if how == "self_custody":
        return {"status": "self_custody", "holderName": None}
    if how == "statement":
        return {"status": "in_review", "holderName": None}
    if how == "api" and holder_name:
        return {"status": "matched" if names_match(holder_name, names) else "mismatch", "holderName": holder_name}
    return {"status": "proof_needed", "holderName": holder_name}


def check_can_prove(c: dict[str, Any]) -> None:
    if collateral.ownership_status(c) not in ("proof_needed", "rejected", "mismatch"):
        raise ApiError(409, "ownership_not_needed", "We don't need anything more to show this account is yours.")


def proof_uploaded(c: dict[str, Any], document_id: str, at: str) -> dict[str, Any]:
    return {**(c.get("ownership") or {}), "status": "in_review", "proofDocumentId": document_id, "proofAt": at}


def staff_ownership(in_name: bool, holder_name: str | None, staff: str, at: str) -> dict[str, Any]:
    out: dict[str, Any] = {"status": "verified" if in_name else "rejected", "checkedBy": staff, "checkedAt": at}
    if holder_name:
        out["holderName"] = holder_name
    return out


def key_hint(fields: dict[str, str]) -> str | None:
    key = fields.get("apiKey") or fields.get("address")
    return f"…{key[-4:]}" if key else None


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(9)}"


def holding_id(connection_id: str, asset: str) -> str:
    return f"h_{hashlib.sha256(f'{connection_id}:{asset}'.encode()).hexdigest()[:12]}"


def holdings_from(connection_id: str, raw: list[dict[str, Any]], prices: dict[str, float], priced_at: str) -> list[dict[str, Any]]:
    """Provider balances → holding rows (one per asset, zero balances dropped, AUD price attached)."""
    merged: dict[str, dict[str, float]] = {}
    for r in raw:
        code = collateral.asset_code(r["asset"])
        qty, avail = float(r.get("quantity") or 0), float(r.get("available", r.get("quantity")) or 0)
        if qty <= 0:
            continue
        m = merged.setdefault(code, {"quantity": 0.0, "available": 0.0})
        m["quantity"] += qty
        m["available"] += max(0.0, min(avail, qty))
    out = []
    for code, m in sorted(merged.items()):
        out.append({
            "id": holding_id(connection_id, code),
            "asset": code,
            "quantity": round(m["quantity"], 8),
            "available": round(m["available"], 8),
            "priceAud": float(prices.get(code) or 0),
            "pricedAt": priced_at,
        })
    return out


# ── simulated provider (development, tests and the demo) ─────────────────────
SIMULATED_HOLDINGS: dict[str, list[dict[str, Any]]] = {
    "binance": [{"asset": "BTC", "quantity": 0.42, "available": 0.42}, {"asset": "ETH", "quantity": 6.5, "available": 6.5}, {"asset": "USDT", "quantity": 1250}],
    "kraken": [{"asset": "XXBT", "quantity": 0.61, "available": 0.61}, {"asset": "ETH", "quantity": 3.2, "available": 0}],
    "coinspot": [{"asset": "BTC", "quantity": 0.18}, {"asset": "ETH", "quantity": 4.0}, {"asset": "SOL", "quantity": 40}],
    "swyftx": [{"asset": "BTC", "quantity": 0.35}, {"asset": "XRP", "quantity": 2200}],
    "moomoo": [{"asset": "BTC", "quantity": 0.12}],
    "revolut": [{"asset": "BTC", "quantity": 0.08}, {"asset": "ETH", "quantity": 1.1}],
    "cmc": [{"asset": "BTC", "quantity": 0.05}],
    "wallet:bitcoin": [{"asset": "BTC", "quantity": 0.95}],
    "wallet:ethereum": [{"asset": "ETH", "quantity": 12.0}],
}


SIMULATED_OTHER_HOLDER = "Jordan Example"


def simulated_read(p: dict[str, Any], fields: dict[str, str], names: dict[str, Any] | None = None) -> dict[str, Any]:
    """What the simulated provider 'finds'. A key containing "withdraw" or "trade" shows the refusal.
    Providers that return the holder's name (Swyftx) give the applicant's own name, or another
    person's when the key contains "other", so the name check can be tried both ways."""
    key = (fields.get("apiKey") or "").lower()
    if "withdraw" in key or "trade" in key:
        raise not_read_only(p)
    sample = SIMULATED_HOLDINGS["wallet:" + fields["network"]] if p["method"] == "address" else SIMULATED_HOLDINGS[p["id"]]
    holder = None
    if p.get("ownership") == "api":
        holder = SIMULATED_OTHER_HOLDER if "other" in key else ((names or {}).get("display") or None)
    return {"holdings": [dict(h) for h in sample], "permissions": "read_only", "account": None, "holderName": holder}


def not_read_only(p: dict[str, Any]) -> ApiError:
    return ApiError(
        422, "not_read_only",
        f"This {p['name']} key can trade, transfer or withdraw, so we can't use it. Create a new key with read access only, then try again. "
        "You can delete the old key in your account settings.",
        {"field": "apiKey"},
    )


def demo_prices() -> dict[str, float]:
    return {k: float(v) for k, v in collateral.POLICY["demoPricesAud"].items()}


# ── response ─────────────────────────────────────────────────────────────────
def providers_view() -> list[dict[str, Any]]:
    return [
        {"id": p["id"], "name": p["name"], "monogram": p["monogram"], "method": p["method"], "transfer": p["transfer"],
         "ownership": p.get("ownership") or "proof",
         "fields": [{"id": f, "label": (p.get("fieldLabels") or {}).get(f, f), "secret": f == "apiSecret"} for f in p.get("fields") or []],
         "steps": list(p.get("steps") or []), "helpUrl": p.get("helpUrl")}
        for p in collateral.POLICY["providers"]
    ]


def view(record: dict[str, Any] | None, loan_type: Any, loan_amount: Any, now: datetime, *, simulated: bool) -> dict[str, Any]:
    """GET / POST / PUT / DELETE …/collateral response (CollateralView)."""
    rec = record or {}
    rows = collateral.holdings(rec)
    by_conn: dict[str, list[dict[str, Any]]] = {}
    for h in rows:
        by_conn.setdefault(h["connectionId"], []).append({
            k: h[k] for k in ("id", "asset", "assetName", "quantity", "available", "priceAud", "pricedAt", "valueAud", "pledgeable", "reason", "ownership")
        })
    pledges = collateral.clean_pledges(rec, rec.get("pledges") or {})
    return {
        "simulated": simulated,
        "policy": {
            "minimumLoan": collateral.minimum_loan(loan_type),
            "assets": [{"code": a["code"], "name": a["name"], "maxLvr": a["maxLvr"], "marginCallLvr": a["marginCallLvr"], "saleLvr": a["saleLvr"]}
                       for a in collateral.POLICY["assets"] if a.get("eligible")],
            "priceSource": collateral.POLICY["valuation"]["priceSource"],
            "settlementNote": collateral.POLICY["valuation"]["settlementNote"],
            "transferNotes": dict(collateral.POLICY["transferNotes"]),
            "ownership": {k: {"label": v["label"], "tone": v["tone"]} for k, v in collateral.OWNERSHIP.items()},
            "proofHelp": collateral.POLICY["ownership"]["proofHelp"],
            "selfCustodyNote": collateral.POLICY["ownership"]["selfCustodyNote"],
        },
        "providers": providers_view(),
        "connections": [
            {"id": c["id"], "provider": c["provider"], "providerName": collateral.PROVIDERS.get(c["provider"], {}).get("name", c["provider"]),
             "method": c["method"], "status": c["status"], "verified": bool(c.get("verified")), "keyHint": c.get("keyHint"),
             "network": c.get("network"), "permissions": c.get("permissions"), "readAt": c.get("readAt"),
             "transfer": collateral.PROVIDERS.get(c["provider"], {}).get("transfer", "no"),
             "authorizeUrl": c.get("authorizeUrl") if c["status"] == "pending" else None,
             "ownership": collateral.ownership_status(c), "holderName": (c.get("ownership") or {}).get("holderName"),
             "holdings": by_conn.get(c["id"], [])}
            for c in rec.get("connections") or []
        ],
        "pledges": [{"holdingId": k, "quantity": v} for k, v in pledges.items()],
        "suggestedPledges": [{"holdingId": k, "quantity": v} for k, v in collateral.suggest(rec, float(loan_amount or 0)).items()],
        "valuation": collateral.evaluate(rec, loan_type, loan_amount, now),
    }
