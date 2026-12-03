"""
RATE OFFER POLICY — Unified Loans pricing rules (the only implementation — ported from the retired TypeScript engine/pricing/ratePolicy.ts).

Every number the rate predictor uses lives here. Change pricing appetite by
editing this file, never the predictor logic.
"""

from __future__ import annotations

import math
import re
from typing import Any

from ..reference import ASSESSMENT

INF = math.inf

RATE_POLICY_VERSION = "UL-PRICING-2026.10"

# ── 1. Scorecard factors (max risk points; total = 100) ─────────────────────
FACTORS = {
    "credit": {"max": 30, "label": "Credit score (Equifax)"},
    "capacity": {"max": 15, "label": "Serviceability headroom (NSR)"},
    "debt": {"max": 10, "label": "Debt burden (DSR / DTI)"},
    "employment": {"max": 10, "label": "Employment type & tenure"},
    "evidence": {"max": 8, "label": "Income evidence"},
    "stability": {"max": 7, "label": "Housing & residential stability"},
    "security": {"max": 10, "label": "Security, LVR & asset"},
    "conduct": {"max": 5, "label": "Bank account conduct"},
    "structure": {"max": 5, "label": "Loan size & term"},
}

CREDIT = {"best": 900, "worst": 450, "missingPoints": 18}  # Equifax 0–1200 scale
CAPACITY = {"referenceRate": 12.0, "bestNsr": 1.6, "worstNsr": 1.05}
DEBT = {"dsrBest": 10, "dsrWorst": 50, "dsrMax": 6, "dtiBest": 1, "dtiWorst": 7, "dtiMax": 4}
EMPLOYMENT = {
    "type": {"full-time": 0, "part-time": 2, "contract": 4, "casual": 5, "self-employed": 5, "other": 6, "not-employed": 8},
    "tenure": [[36, 0], [12, 1], [6, 3], [0, 5]],  # [min months, points]
    "missingTenure": 3,
}
EVIDENCE = {"verified": 0, "minorVariance": 3, "unverified": 5, "mismatch": 8}
STABILITY = {
    "housing": {"mortgage": 0, "owner": 0, "rent---agent": 2, "rent---private": 2, "family": 3, "boarding": 4},
    "address": [[36, 0], [12, 1], [0, 3]],
}
SECURITY = {
    "unsecured": 8,
    "securedPersonal": 4,
    "vehicle": {"new": 0, "demo": 0, "used": 2},
    "lvr": [[0.8, 0], [1.0, 2], [1.2, 4], [INF, 6]],
    "privateSale": 1,
}
CONDUCT = {"clean": 0, "notConnected": 2, "dishonours": 4, "gambling": 5}
STRUCTURE = {"lti": [[0.2, 0], [0.4, 2], [INF, 4]], "longTermMonths": 72, "longTermPoints": 1}

# ── 2. Grades ───────────────────────────────────────────────────────────────
GRADES = [
    {"id": "A", "max": 15, "label": "Prime+", "action": "Auto-offer at predicted rate"},
    {"id": "B", "max": 28, "label": "Prime", "action": "Auto-offer at predicted rate"},
    {"id": "C", "max": 42, "label": "Near-prime", "action": "Offer; confirm with lender quote before settlement"},
    {"id": "D", "max": 58, "label": "Specialist", "action": "Lender quote required before presenting"},
    {"id": "E", "max": 100, "label": "High risk", "action": "Refer to Head of Credit — no automated rate"},
]

# Predicted lender grades (the lender always assigns the final grade).
LENDER_GRADE_MAP = {
    "liberty": [[10, "AAA"], [15, "AA"], [22, "A+"], [28, "A"], [36, "B+"], [46, "B"], [100, "C"]],
    "pepper": [[25, "A"], [42, "B"], [100, "C"]],
}

# ── 3. Band positioning ─────────────────────────────────────────────────────
POSITION = {"floorAt": 8, "ceilingAt": 70}
# Lenders whose band is already selected by bureau score (don't double count).
SCORE_BANDED = [re.compile(r"^Wisr"), re.compile(r"^Alex Bank")]

# ── 4. Offer & governance rules ─────────────────────────────────────────────
OFFER = {
    "roundTo": 0.01,
    "serviceabilityBuffer": 2.0,  # house serviceability tested at predicted + 2.00%
    "stressBuffer": 3.0,  # shown to customer/broker as a sensitivity
    "responsibleLendingFlagAbove": 20.0,  # predicted rate above this → "not unsuitable" review
    "confidence": [  # expected absolute error → label
        {"max": 0.35, "id": "high", "label": "High"},
        {"max": 1.0, "id": "medium", "label": "Medium"},
        {"max": INF, "id": "low", "label": "Low — quote before presenting"},
    ],
    "proxyPenalty": 0.35,  # added error when a lender grade/score is inferred, not supplied
    "rankingPenalty": {"lowConfidence": 5, "proxyGrade": 3},  # points off the shortlist score
}

# ── 5. Calibration ──────────────────────────────────────────────────────────
CALIBRATION = {
    "minQuotes": 3,  # apply a lender offset once this many actual quotes are recorded
    "window": 20,  # most recent quotes used
    "reviewMae": 0.5,  # MAE above this → pricing model review for that lender
}

# ── 6. Manager pricing controls (apply to every lender) ─────────────────────
CONTROLS: dict[str, Any] = ASSESSMENT["pricingControls"]  # contracts/reference-data/assessment.json
