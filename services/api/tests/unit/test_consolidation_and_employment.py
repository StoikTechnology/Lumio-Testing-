"""Debt consolidation (personal loans) and the three year employment history rule."""

from app.engine import consolidation
from app.validation import requirements as req


def debt_state(loan=20000, **extra):
    return {
        "loanUse": "personal", "loanType": "personal", "purpose": "debt", "loanAmount": loan,
        "liabilities": {"creditcard": True, "personalloan": True, "bnpl": True},
        "liabilitiesData": {
            "creditcard": {"items": {"1": {"lender": "CBA", "cardLimit": 10000, "currentBalance": 6200, "monthlyRepayments": 250, "consolidate": True}}},
            "personalloan": {"items": {"1": {"lender": "ANZ", "currentBalance": 8150, "monthlyRepayments": 410, "consolidate": True}}},
            "bnpl": {"items": {"1": {"lender": "Afterpay", "amountBorrowed": 900, "currentBalance": 600, "monthlyRepayments": 150}}},
        },
        **extra,
    }


def labels(out):
    return [x["label"] for x in out]


def test_only_personal_loans_for_debt_consolidation():
    assert consolidation.summary({**debt_state(), "purpose": "travel"}) is None
    assert consolidation.summary({**debt_state(), "loanType": "car"}) is None
    assert consolidation.summary(debt_state()) is not None


def test_payout_and_surplus():
    plan = consolidation.summary(debt_state(20000))
    assert plan["count"] == 2 and plan["payout"] == 14350 and plan["monthlyFreed"] == 660
    assert plan["surplus"] == 5650 and plan["shortfall"] == 0 and plan["needsSurplusUse"]
    assert "Tell us what the rest of your loan is for, or lower your loan amount" in labels(req.liabilities(debt_state(20000)))
    assert not any("consolidat" in x.lower() or "rest of your loan" in x for x in labels(req.liabilities(debt_state(20000, consolidationSurplusUse="travel"))))


def test_other_needs_a_description_and_lower_needs_the_lower_amount():
    assert "Tell us what the rest of your loan is for" in labels(req.liabilities(debt_state(20000, consolidationSurplusUse="other")))
    ok = debt_state(20000, consolidationSurplusUse="other", consolidationSurplusNote="Moving costs")
    assert not any("rest of your loan" in x for x in labels(req.liabilities(ok)))
    assert "Lower your loan amount to the amount you're consolidating" in labels(req.liabilities(debt_state(20000, consolidationSurplusUse="lower")))


def test_shortfall_raises_the_loan_to_the_payout():
    plan = consolidation.summary(debt_state(10000))
    assert plan["shortfall"] == 4350 and plan["requiredLoanAmount"] == 14350
    assert "Your loan amount needs to cover the debts you're consolidating" in labels(req.liabilities(debt_state(10000)))
    exact = consolidation.summary(debt_state(14350, consolidationSurplusUse="lower"))
    assert exact["surplus"] == 0 and exact["shortfall"] == 0
    assert not any("loan amount" in x.lower() for x in labels(req.liabilities(debt_state(14350, consolidationSurplusUse="lower"))))


def test_a_debt_must_be_chosen():
    s = debt_state()
    for v in s["liabilitiesData"].values():
        for it in v["items"].values():
            it.pop("consolidate", None)
    assert any(x.startswith("Choose the debts to consolidate") for x in labels(req.liabilities(s)))


def profile_state(history):
    return {"employmentTypes": ["full-time"], "empHistory": {"full-time": history}}


def emp_labels(history):
    return [x for x in labels(req.profile(profile_state(history))) if "year" in x]


def test_years_in_role_is_required():
    assert "Full time job: enter your years in role" in emp_labels([{"employer": "Acme", "months": 6}])
    assert "Full time job: enter your years in role" not in emp_labels([{"employer": "Acme", "years": 0, "months": 6}])


def test_three_years_of_history():
    assert emp_labels([{"employer": "Acme", "years": 3}]) == []
    short = emp_labels([{"employer": "Acme", "years": 1, "months": 8}])
    assert short == ["Lenders need 3 years of employment history. Add 1 year 4 months of previous employment"]
    assert emp_labels([{"employer": "Acme", "years": 1, "months": 8}, {"employer": "Before", "years": 1, "months": 4}]) == []
