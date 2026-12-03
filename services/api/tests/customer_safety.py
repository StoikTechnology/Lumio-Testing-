"""What the customer's browser must never receive (shared by the unit and integration tests).

`assert_customer_safe(view)` scans the serialised customer view — every key and every string —
for internal credit-policy detail: risk grades and scores, bureau names, policy-fit numbers, the
rate build-up, pricing-control flags, house thresholds and other parties' private facts.

`copy_problems(text)` checks one string of customer copy against the house style
(docs/CONTENT_STYLE.md): no dash or hyphen of any kind, never "Unified Loans", no "e.g./i.e./etc.",
and no arrows or "·" inside sentences.

There is deliberately NO exception for the word "score": no customer-view key or text contains it
(the customer's own credit score is never sent back — only `CreditSummary.scoreBand` on the separate
credit-check response, which is not part of the customer assessment)."""

from __future__ import annotations

import json
import re
from typing import Any

FORBIDDEN_TEXT: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bgrade [A-E]\b", re.I), "risk grade"),
    (re.compile(r"risk \d+/100", re.I), "risk score"),
    (re.compile(r"\d+/100"), "policy-fit / risk score out of 100"),
    (re.compile(r"equifax|\billion\b|experian", re.I), "credit bureau name"),
    (re.compile(r"bureau", re.I), "credit bureau"),
    (re.compile(r"score", re.I), "credit / risk score"),
    (re.compile(r"into band", re.I), "rate build-up"),
    (re.compile(r"Locked"), "pricing-control lock flags"),
    (re.compile(r"rateFlex"), "manager rate flex"),
    (re.compile(r"HOUSE"), "house policy identifiers"),
    (re.compile(r"property-backed|homeowner", re.I), "another party's home ownership"),
    (re.compile(r"(?<![\d,.$])700(?![\d,]|\.\d)"), "credit-score cut-off (low doc, non-property-backed)"),
    (re.compile(r"Policy fit|Rate call|uncalibrated|quote before presenting|expected error|data gap|rate drivers", re.I),
     "internal assessment annotation"),
    (re.compile(r"\bNSR\b|\bDSR\b|\bDTI\b"), "internal serviceability ratios in prose"),
    (re.compile(r"for the lender to confirm|documented rules|lender matrix", re.I), "rule counts / policy matrix"),
    (re.compile(r"Confirm income with the customer", re.I), "staff instructions"),
]

FORBIDDEN_KEYS = {
    "rateFlex", "controls", "brokerageLocked", "rateFlexLocked", "basis", "pct", "calibrated", "confidence", "rateConfidence",
    "approval", "approvalMode", "fit", "policyFit", "conductNote", "capacityNote", "stabilityNote", "estimateVersion",
    "predictedRate", "homeowner", "bureauScore", "grade", "contributions", "thresholds", "rules", "prediction", "metrix",
}  # fmt: skip


CUSTOMER_DECISIONS = {"refer", "quote", "incomplete", "decline", "policy_review", None}


def _decisions(o: Any) -> set[Any]:
    if isinstance(o, dict):
        return ({o["decision"]} if "decision" in o else set()) | {d for v in o.values() for d in _decisions(v)}
    if isinstance(o, list):
        return {d for v in o for d in _decisions(v)}
    return set()


def _keys(o: Any) -> set[str]:
    if isinstance(o, dict):
        return set(o) | {k for v in o.values() for k in _keys(v)}
    if isinstance(o, list):
        return {k for v in o for k in _keys(v)}
    return set()


def leaks(view: Any) -> list[str]:
    """Every internal detail found in the serialised view (empty = safe)."""
    text = json.dumps(view, ensure_ascii=False)
    out = [f"{why}: …{text[max(0, m.start() - 60):m.end() + 60]}…" for rx, why in FORBIDDEN_TEXT if (m := rx.search(text))]
    out += [f"internal key {k!r}" for k in sorted(_keys(view) & FORBIDDEN_KEYS)]
    # A lender's status may reach the customer (the journey shows panel lenders that need a quote or
    # don't fit), but only as one of these coarse values: never a rule, reason or score.
    out += [f"lender decision {d!r}" for d in sorted(_decisions(view) - CUSTOMER_DECISIONS)]
    return out


def assert_customer_safe(view: Any, where: str = "") -> None:
    found = leaks(view)
    assert not found, f"customer view leaks internal detail{f' ({where})' if where else ''}:\n  " + "\n  ".join(found)


# ── customer copy house style (docs/CONTENT_STYLE.md) ───────────────────────────────────────
# Same dash rule as apps/web/scripts/content/extract.ts (`npm run content:lint`): any typographic dash or
# minus sign, a spaced hyphen, or a hyphenated word.
DASH = re.compile(r"[\u2010-\u2015\u2212]|\s-\s|[A-Za-z]-[A-Za-z]")
# Spelled with a hyphen by their owners (the content lint's allow list).
ALLOWED_NAMES = re.compile(r"Mercedes-Benz|Rolls-Royce|Harley-Davidson|Coca-Cola")
STYLE_RULES: list[tuple[re.Pattern[str], str]] = [
    (DASH, "dash or hyphen"),
    (re.compile(r"unified\s*loans", re.I), "names Unified Loans (the brand is Lumio Finance)"),
    (re.compile(r"\b(?:e\.g|i\.e|etc)\b", re.I), "abbreviation (write 'for example')"),
    (re.compile(r"[→←·]"), "arrow or '·' in a sentence"),
]


def copy_problems(text: str, own: tuple[str, ...] | list[str] = ()) -> list[str]:
    """House style problems in one string of customer copy (empty = clean). `own` is the customer's own
    data quoted back as they gave it (an employer or a name), which is exempt."""
    t = ALLOWED_NAMES.sub("", text)
    for x in own:
        t = t.replace(x, "")
    return [why for rx, why in STYLE_RULES if rx.search(t)]
