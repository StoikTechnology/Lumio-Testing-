"""Personal-screen rules (app/validation/requirements.py), the same cases as apps/web/tests/web.test.ts."""

from app.aion.mapping import build_section
from app.validation.requirements import missing_for


def labels(screen: str, state: dict) -> list[str]:
    return [m["label"] for m in missing_for(screen, state, None)]


def targets(screen: str, state: dict) -> list[str]:
    return [m["target"] for m in missing_for(screen, state, None)]


def test_privacy_marks_the_first_unticked_declaration():
    assert targets("privacy", {"checkedConsents": []}) == ['[data-req="consent-0"]']
    assert targets("privacy", {"checkedConsents": [0, 2]}) == ['[data-req="consent-1"]']
    assert targets("privacy", {"checkedConsents": [0, 1]}) == ['[data-req="consent-2"]']
    assert targets("privacy", {"checkedConsents": [0, 1, 2]}) == ['[data-req="consent-4"]']
    assert targets("privacy", {"checkedConsents": [0, 1, 2, 4]}) == ['[data-req="consent-5"]']
    assert targets("privacy", {"checkedConsents": [0, 1, 2, 4, 5]}) == []
    assert targets("privacy", {"flowOverride": "director", "checkedConsents": [0, 1, 2, 4, 5]}) == ['[data-req="consent-3"]']


def test_material_answers_must_be_chosen():
    p = labels("profile", {"dependants": ""})
    for want in ("Choose your residency status", "Choose your relationship status", "Choose how many dependants you have",
                 "Choose your living situation"):  # fmt: skip
        assert want in p
    assert "Choose how many dependants you have" not in labels("profile", {"dependants": 0})
    assert targets("loandetails", {"loanType": "car", "loanTerm": 60}) == ['[data-req="purchase-type"]', '[data-req="vehicle-found"]']
    assert labels("loandetails", {"loanType": "car", "loanTerm": 60, "purchaseType": "dealer", "vehicleFound": False}) == []
    assert labels("loandetails", {}) == ["Choose a loan term"]


def test_assets_liabilities_and_expenses_need_an_answer():
    assert len(labels("assets", {})) == 1
    assert labels("assets", {"noAssets": True}) == []
    assert targets("assets", {"noAssets": True, "livingStatus": "owner"}) == ['[data-req="asset-realestate"]']
    home = {"realestate": {"nextId": 2, "items": {"1": {"financeEnabled": True}}}}
    assert labels("assets", {"livingStatus": "mortgage", "assets": {"realestate": True}, "assetsData": home}) == [
        "Add the lender, balance owing and monthly repayment for your financed asset"]
    home["realestate"]["items"]["1"].update(lender="Westpac", currentBalance="420000", monthlyRepayment="2600")
    assert labels("assets", {"livingStatus": "mortgage", "assets": {"realestate": True}, "assetsData": home}) == []
    assert len(labels("liabilities", {})) == 1
    assert labels("liabilities", {"noLiabilities": True}) == []
    assert labels("expenses", {}) == ["Check your living expenses, then confirm them"]
    renter = {"livingStatus": "rent---agent", "expensesConfirmed": True}
    assert labels("expenses", {**renter, "rent": {"sole": "yes"}}) == ["Enter your rent"]
    assert labels("expenses", {**renter, "rent": {"sole": "no", "fullAmount": "900"}}) == []


def test_consents_record_the_accepted_document_versions():
    from datetime import UTC, datetime

    now = datetime(2026, 10, 13, tzinfo=UTC)
    data = build_section("consents", {"checkedConsents": [0, 1, 2]}, None, now)["data"]
    assert [(d["id"], d["version"], d["accepted"]) for d in data["documents"]] == [("creditGuide", "2026-10", True), ("privacyPolicy", "2026-10", True)]
    data = build_section("consents", {"checkedConsents": [0, 1]}, None, now)["data"]
    assert not any(d["accepted"] for d in data["documents"])


def test_middle_name_or_the_no_middle_name_tick():
    """First, middle and last name as on their ID: a middle name, or "I don't have a middle name"."""
    from app.validation.requirements import MIDDLE_NAME_LABEL

    assert MIDDLE_NAME_LABEL == "Enter your middle name, or tick I don't have a middle name"
    p = labels("profile", {})
    assert p[:3] == ["Enter your first name", MIDDLE_NAME_LABEL, "Enter your last name"], "field order: first, middle, last"
    assert '[data-req="middle-name"]' in targets("profile", {})
    assert MIDDLE_NAME_LABEL not in labels("profile", {"middleName": "Mary"})
    assert MIDDLE_NAME_LABEL not in labels("profile", {"noMiddleName": True})
    assert MIDDLE_NAME_LABEL in labels("profile", {"middleName": "   "}), "blank is not a middle name"
    assert MIDDLE_NAME_LABEL in labels("profile", {"noMiddleName": False})
    assert MIDDLE_NAME_LABEL in labels("profile", {"noMiddleName": "true"}), "only a real tick counts"


def test_middle_name_in_the_personal_section_and_the_full_name():
    from datetime import UTC, datetime

    from app.aion.schema import PII_PATHS, mask_pii
    from app.engine.applicant_profile import build_applicant_profile

    now = datetime(2026, 10, 19, tzinfo=UTC)
    st = {"firstName": " Jane ", "middleName": " Mary ", "lastName": "Smith"}

    def personal(state: dict) -> dict:
        return build_section("applicant.personal", state, {"profile": build_applicant_profile(state, now)}, now)["data"]

    data = personal(st)
    assert (data["firstName"], data["middleName"], data["lastName"], data["noMiddleName"]) == ("Jane", "Mary", "Smith", False)
    data = personal({**st, "middleName": "", "noMiddleName": True})
    assert (data["middleName"], data["noMiddleName"]) == (None, True)
    data = personal({**st, "noMiddleName": True})
    assert data["middleName"] is None, "the tick wins over a leftover middle name"
    assert "middleName" in PII_PATHS
    assert mask_pii({"middleName": "Mary"}) == {"middleName": "M•••y"}
    # The full name everywhere it is shown (Final summary, staff workspace); initials stay first + last in the browser.
    a = build_applicant_profile({**st, "firstName": "Jane", "lastName": "Smith"}, now)["applicant"]
    assert (a["name"], a["middleName"]) == ("Jane Mary Smith", "Mary")
    a = build_applicant_profile({"firstName": "Jane", "lastName": "Smith", "noMiddleName": True}, now)["applicant"]
    assert a["name"] == "Jane Smith" and "middleName" not in a


def test_under_18_on_your_profile():
    """Applicants must be 18 or older: a date of birth under 18 blocks Continue with a clear reason."""
    from datetime import datetime

    from app.validation.requirements import UNDER_AGE_LABEL, is_under_age

    today = datetime(2026, 10, 19)
    assert UNDER_AGE_LABEL == "You need to be 18 or older to apply"

    def under(dob: str) -> bool:
        return UNDER_AGE_LABEL in [m["label"] for m in missing_for("profile", {"dob": dob}, None, today)]

    assert under("2010-01-01")
    assert under("2008-10-20"), "the day before their 18th birthday"
    assert not under("2008-10-19"), "18 today"
    assert not under("1990-05-03")
    assert [m["target"] for m in missing_for("profile", {"dob": "2010-01-01"}, None, today) if m["label"] == UNDER_AGE_LABEL] == ['[data-req="dob"]']
    no_dob = [m["label"] for m in missing_for("profile", {}, None, today)]
    assert "Enter your date of birth" in no_dob and UNDER_AGE_LABEL not in no_dob, "no date yet: ask for it, don't say they're under 18"
    assert not is_under_age("not a date", today)
    # Born 29 February: 18 on 1 March in a year without one.
    assert is_under_age("2008-02-29", datetime(2026, 2, 28)) and not is_under_age("2008-02-29", datetime(2026, 3, 1))
    # The server's own "today" is the latest date anywhere (it never blocks what the browser allowed).
    from app.validation.requirements import latest_today

    assert latest_today().tzinfo is None
