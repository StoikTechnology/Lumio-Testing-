"""Customer copy outside the assessment view follows the house style (docs/CONTENT_STYLE.md):
the Continue "what's missing" labels (app/validation/requirements.py, mirrored in
apps/web/src/validations/screenRequirements.ts) and every error message a customer, director or
joint applicant can read. The assessment view itself is checked in test_customer_view.py."""

import ast
import gzip
import json
from pathlib import Path

import pytest

from app.engine.reference import INCOME_TYPES
from app.validation.requirements import RULES, landline_error, missing_for
from tests.customer_safety import copy_problems

ROOT = Path(__file__).resolve().parents[2]
FIX = sorted((ROOT.parents[1] / "contracts/fixtures/engine/journey").glob("*.json.gz"))
EMPLOYMENT = ["full-time", "part-time", "casual", "contract", "self-employed"]

# States that leave every mandatory item empty, so every label is produced at least once.
EVERYTHING_MISSING = [
    {
        "employmentTypes": EMPLOYMENT,
        "empHistory": {t: [{"phone": "0412345678"}] for t in EMPLOYMENT},
        "relationshipStatus": "married",
        "partnerSupport": True,
        "partner": {},
        "incomeTypes": [t["id"] for t in INCOME_TYPES],
        "incomeEntries": {},
        "liabilities": {"creditcard": True, "personalloan": True, "vehicle": True, "bnpl": True, "other": True},
        "liabilitiesData": {
            "creditcard": {"items": {"a": {}, "b": {}}},
            "personalloan": {"items": {"a": {}}},
            "vehicle": {"items": {}},
            "bnpl": {"items": {"a": {}}},
            "other": {"items": {"a": {}}},
        },
        "realEstateLinks": {"r1": {}},
        "business": {},
    },
    {"relationshipStatus": "defacto", "loanType": "car", "jointApplicant": True, "joint": {}},
    {"flowOverride": "director"},
    {"relationshipStatus": "married", "partnerSupport": None},
]
CARDS = {"cards": [{"id": "wisr"}]}


def _labels() -> set[str]:
    out = set()
    for state in EVERYTHING_MISSING:
        for screen in RULES:
            out |= {m["label"] for m in missing_for(screen, state, CARDS)}
    for case in FIX:
        with gzip.open(case, "rt", encoding="utf-8") as f:
            missing = json.load(f)["expect"]["missing"]
        out |= {m["label"] for items in missing.values() for m in items}
    out |= {m for m in (landline_error(v) for v in ["", "0412345678", "123"]) if m}
    return out


def test_requirement_labels_cover_every_rule():
    labels = _labels()
    assert {"Enter your first name", "Full time job: enter your employer's name", "Credit card 2: enter the credit limit",
            "Home loan: add the lender on the Assets screen", "Enter your joint applicant's full name",
            "Tell us if your partner's income helps with living expenses", "Choose one of your top matches",
            "Self employed: enter your business name or ABN"} <= labels  # fmt: skip
    assert len(labels) > 40


def test_requirement_labels_follow_the_house_style():
    bad = [f"{label} ({', '.join(why)})" for label in sorted(_labels()) if (why := copy_problems(label))]
    assert not bad, "Continue labels break the house style:\n  " + "\n  ".join(bad)


# ── error messages (ApiError) ───────────────────────────────────────────────────────────────
# Staff only: the credit team's console and workflow (never reached from the customer journey or portal).
STAFF_ONLY = {"app/api/v1/staff.py", "app/services/workflow.py", "app/demo/routes/staff.py"}
STAFF_MESSAGES = {"Staff credentials required"}


def _message(node: ast.expr, consts: dict[str, str]) -> str | None:
    """The message argument as text ({…} for interpolated values), or None if it isn't literal."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else "{…}" for v in node.values)
    if isinstance(node, ast.Name):
        return consts.get(node.id)
    return None


def _api_errors() -> list[tuple[str, int, str]]:
    out = []
    for path in sorted((ROOT / "app").rglob("*.py")):
        rel = path.relative_to(ROOT).as_posix()
        if rel in STAFF_ONLY:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        consts = {t.id: n.value.value for n in ast.walk(tree) if isinstance(n, ast.Assign) and isinstance(n.value, ast.Constant)
                  and isinstance(n.value.value, str) for t in n.targets if isinstance(t, ast.Name)}  # fmt: skip
        for n in ast.walk(tree):
            if isinstance(n, ast.Call) and getattr(n.func, "id", None) == "ApiError" and len(n.args) >= 3:
                msg = _message(n.args[2], consts)
                assert msg is not None, f"{rel}:{n.lineno}: ApiError message isn't a literal, so it can't be checked"
                if msg not in STAFF_MESSAGES and not msg.startswith("Requires role"):
                    out.append((rel, n.lineno, msg))
    return out


def test_every_customer_error_message_is_found():
    found = _api_errors()
    assert len(found) >= 30
    assert any("verification code" in m for _, _, m in found)


@pytest.mark.parametrize(("where", "line", "message"), _api_errors(), ids=lambda x: str(x)[:40])
def test_customer_error_messages_follow_the_house_style(where, line, message):
    assert not copy_problems(message), f"{where}:{line}: {message} ({copy_problems(message)})"
    assert message.endswith("."), f"{where}:{line}: say what happened and what to do next, as full sentences: {message}"
    assert message[:1].isupper()


def test_request_validation_error_message_follows_the_house_style():
    src = (ROOT / "app/core/errors.py").read_text(encoding="utf-8")
    msg = next(n.value for n in ast.walk(ast.parse(src)) if isinstance(n, ast.Constant) and str(n.value).startswith("We couldn't read"))
    assert not copy_problems(msg) and msg.endswith(".")
