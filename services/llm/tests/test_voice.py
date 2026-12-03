"""The customer voice safety net (app/anika/voice.py): no dash or hyphen reaches the customer."""

import re

import pytest

from app.anika.explain import template
from app.anika.voice import has_dash, sanitise
from app.extract.payslip import NET_ABOVE_GROSS, NOT_RECONCILED, YTD_BELOW, _rules_result, reconcile


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("Rates range from 5.95–26.95% p.a.", "Rates range from 5.95 to 26.95% p.a."),
        ("About $450 - $1,990 a week.", "About $450 to $1,990 a week."),
        ("Terms of 1-7 years.", "Terms of 1 to 7 years."),
        ("Good news — Wisr fits.", "Good news, Wisr fits."),
        ("Good news—Wisr fits.", "Good news, Wisr fits."),
        ("Good news -- Wisr fits.", "Good news, Wisr fits."),
        ("You're full-time and self-employed, so a 3-year loan fits.", "You're full time and self employed, so a 3 year loan fits."),
        ("Monday–Friday", "Monday to Friday"),
        ("- Upload payslips\n- Finish the steps", "Upload payslips\nFinish the steps"),
        ("Paid on 2026-10-12.", "Paid on 12 October 2026."),
        ("A balance of −$50.", "A balance of minus $50."),
        ("It's an estimate — not an offer.", "It's an estimate, not an offer."),
        ("About 11.9% p.a., around $120 a week.", "About 11.9% p.a., around $120 a week."),
        ("Your Mercedes-Benz loan — estimated.", "Your Mercedes-Benz loan, estimated."),
    ],
)
def test_sanitise_replaces_dashes_with_punctuation(raw, clean):
    out = sanitise(raw)
    assert out == clean
    assert not has_dash(out)


def test_sanitise_leaves_clean_text_alone():
    text = "I estimate Wisr at about 11.9% p.a. (comparison rate 12.4% p.a.). The lender confirms your final rate."
    assert sanitise(text) == text
    assert sanitise("") == ""


def test_has_dash_matches_the_content_lint():
    for s in ["A — B", "1–7", "low-doc", "a - b", "−5"]:
        assert has_dash(s), s
    for s in ["$450 to $1,990", "Mercedes-Benz", "full time"]:
        assert not has_dash(s), s


@pytest.mark.parametrize("topic", ["matches", "repayment", "next-steps"])
@pytest.mark.parametrize(
    "facts",
    [
        {"lenders": [{"name": "Wisr", "rate": 11.9, "comparisonRate": 12.4, "weeklyRepayment": 120}, {"name": "NOW Finance"}],
         "weeklyRepayment": 120, "termMonths": 60},
        {"lenders": [{"name": "Wisr", "rate": 11.9}]},
        {},
    ],
)  # fmt: skip
def test_templates_are_customer_copy(topic, facts):
    text = template(topic, facts)
    assert not has_dash(text) and "estimate" in text.lower() and "  " not in text


def test_payslip_warnings_reach_the_customer_without_dashes():
    llm = {"fields": {"grossThisPeriod": 3000, "netThisPeriod": 3500, "taxThisPeriod": 100, "ytdGross": 1000,
                      "hourlyRate": "abc", "payDate": "not-a-date", "warnings": ["Net pay looks odd — check it", "Year-to-date figure missing"]}}  # fmt: skip
    r = reconcile(llm, {"fields": {"grossThisPeriod": 2000}}, "test-model")
    assert r["warnings"] and not [w for w in r["warnings"] if has_dash(w)], r["warnings"]
    assert NET_ABOVE_GROSS in r["warnings"]
    rules = {"status": "needs_review", "fields": {}, "fieldConfidence": {}, "confidence": 0, "missing": [],
             "warnings": ["Net pay exceeds gross pay", "Gross − tax does not reconcile to net (other deductions?)",
                          "YTD gross is lower than this period gross"]}  # fmt: skip
    out = _rules_result(rules, None)
    assert out["warnings"] == [NET_ABOVE_GROSS, NOT_RECONCILED, YTD_BELOW]
    assert all("gross" not in w.lower() and "net pay" not in w.lower() for w in out["warnings"])
    assert not has_dash(" ".join(_rules_result(None, None)["warnings"]))


# ── house style beyond dashes (docs/CONTENT_STYLE.md) ────────────────────────────────────────
STYLE = re.compile(r"unified\s*loans|\b(?:e\.g|i\.e|etc)\b|[→←·]|\bplease\b", re.I)


def _customer_strings() -> list[str]:
    from app.anika import explain
    from app.extract import payslip

    texts = [explain.DISCLAIMER, explain.COMPARISON, payslip.NOT_A_PAYSLIP, payslip.SCANNED, payslip.AI_FALLBACK,
             *payslip.RULES_WARNINGS.values()]  # fmt: skip
    facts = [
        {"lenders": [{"name": "Wisr", "rate": 11.9, "comparisonRate": 12.4, "weeklyRepayment": 120}, {"name": "NOW Finance"}],
         "weeklyRepayment": 120, "termMonths": 60},
        {"lenders": [{"name": "Wisr", "rate": 11.9}], "termMonths": 48},
        {},
    ]  # fmt: skip
    texts += [template(t, f) for t in ("matches", "repayment", "next-steps") for f in facts]
    llm = {"fields": {"grossThisPeriod": 3000, "netThisPeriod": 2000, "taxThisPeriod": 100, "ytdGross": -50, "superThisPeriod": "x",
                      "periodEnd": "31/02/2026"}}  # fmt: skip
    texts += reconcile(llm, {"fields": {"grossThisPeriod": 2000}}, "test-model")["warnings"]
    return texts


def test_anika_templates_and_payslip_warnings_follow_the_house_style():
    texts = _customer_strings()
    assert len(texts) > 15
    bad = [t for t in texts if has_dash(t) or STYLE.search(t) or not t.endswith(".") or "  " in t]
    assert not bad, bad


def test_repayment_template_reads_well_without_a_weekly_figure():
    assert template("repayment", {"termMonths": 60}).startswith("Your estimated repayment over 60 months is shown on screen.")
