"""Unit tests for app.aion.schema (port of apps/web/src/integrations/aion/schema.js)."""

from __future__ import annotations

import pytest

from app.aion.mapping import AION_SCHEMA_VERSION, SECTION_KEYS
from app.aion.schema import PII_PATHS, REQUIRED, mask_pii, validate_section


def section(key: str, data):
    return {"key": key, "schemaVersion": AION_SCHEMA_VERSION, "data": data}


PERSONAL_OK = {
    "firstName": "Jane", "lastName": "Smith", "dateOfBirth": "1990-05-03", "mobile": "+61412345678",
    "email": "jane.smith@example.com", "addresses": [{"formatted": "12 Example St, Brisbane QLD 4000"}],
}


# ── shape ────────────────────────────────────────────────────────────────────
def test_required_covers_every_section_key():
    assert set(REQUIRED) == set(SECTION_KEYS)


@pytest.mark.parametrize("body", [None, 0, "", "section", 5, False])
def test_non_object_body(body):
    assert validate_section(body) == ["Body must be a section object"]


def test_empty_object_reports_key_version_and_data():
    assert validate_section({}) == ['Unknown section "undefined"', "schemaVersion is required", "data must be an object"]


def test_array_body_counts_as_object_like_js():
    # typeof [] === 'object' in JS, so an array gets the field-level errors instead.
    assert validate_section([1]) == ['Unknown section "undefined"', "schemaVersion is required", "data must be an object"]


def test_unknown_key_and_null_key():
    assert validate_section(section("nope", {})) == ['Unknown section "nope"']
    assert validate_section({"key": None, "schemaVersion": "x", "data": {}}) == ['Unknown section "null"']


@pytest.mark.parametrize("data", [None, "x", 3, True])
def test_data_must_be_object(data):
    assert validate_section(section("household", data)) == ["data must be an object"]


def test_credit_file_is_a_known_key():
    assert validate_section(section("creditFile", {"bureau": "equifax", "score": 700})) == []


# ── required paths ───────────────────────────────────────────────────────────
def test_valid_personal_section():
    assert validate_section(section("applicant.personal", PERSONAL_OK)) == []


def test_missing_required_paths_in_order():
    errs = validate_section(section("applicant.personal", {}))
    assert errs == [f"applicant.personal: {p} is required" for p in REQUIRED["applicant.personal"]]


@pytest.mark.parametrize("blank", [None, ""])
def test_null_and_empty_string_are_missing(blank):
    errs = validate_section(section("loan", {"amountToFinance": blank, "termMonths": 60, "purpose": {"code": "car"}}))
    assert errs == ["loan: amountToFinance is required"]


def test_zero_and_false_count_as_present():
    assert validate_section(section("loan", {"amountToFinance": 0, "termMonths": 0, "purpose": {"code": False}})) == []


def test_dotted_paths_walk_arrays_and_nulls():
    ok = {"sources": [{"type": "wage", "grossAmount": 1000, "frequency": "weekly"}]}
    assert validate_section(section("applicant.income", ok)) == []
    assert validate_section(section("applicant.income", {"sources": []})) == [
        "applicant.income: sources.0.type is required",
        "applicant.income: sources.0.grossAmount is required",
        "applicant.income: sources.0.frequency is required",
    ]
    assert validate_section(section("applicant.income", {"sources": None})) == validate_section(section("applicant.income", {}))
    assert validate_section(section("directors", {"parties": [{"name": "Jane"}]})) == []
    assert validate_section(section("directors", {"parties": [{}]})) == ["directors: parties.0.name is required"]


def test_accepted_false_is_missing_only_for_accepted_paths():
    assert validate_section(section("consents", {"declarations": [{"accepted": False}]})) == ["consents: declarations.0.accepted is required"]
    assert validate_section(section("consents", {"declarations": [{"accepted": True}]})) == []
    # creditCheckConsent false is allowed (the API just must not run a credit check)
    assert validate_section(section("consents", {"declarations": [{"accepted": True}], "creditCheckConsent": False})) == []


def test_sections_without_required_paths():
    for key in ("household", "documents", "bankStatements", "applicant.assets", "applicant.liabilities"):
        assert validate_section(section(key, {})) == []


def test_schema_version_required_alongside_field_errors():
    errs = validate_section({"key": "business", "data": {"entityName": "X", "abn": "1"}})
    assert errs == ["schemaVersion is required", "business: structure is required"]


# ── mobile (E.164) and email rules ───────────────────────────────────────────
@pytest.mark.parametrize("mobile", ["+61412345678", "+61499999999"])
def test_mobile_e164_ok(mobile):
    assert validate_section(section("applicant.personal", {**PERSONAL_OK, "mobile": mobile})) == []


MOBILE_ERR = "applicant.personal: mobile must be an Australian mobile in E.164 (+614…)"


@pytest.mark.parametrize("mobile", ["0412345678", "61412345678", "+61731234567", "+6141234567", "+614123456789", "+61412345678\n", 61412345678])
def test_mobile_e164_rejected(mobile):
    assert validate_section(section("applicant.personal", {**PERSONAL_OK, "mobile": mobile})) == [MOBILE_ERR]


def test_missing_mobile_is_required_not_format_error():
    errs = validate_section(section("applicant.personal", {**PERSONAL_OK, "mobile": None}))
    assert errs == ["applicant.personal: mobile is required"]


def test_mobile_rule_only_for_personal_section():
    assert validate_section(section("household", {"mobile": "0412"})) == []


@pytest.mark.parametrize("email,ok", [
    ("a@b.co", True), ("jane.smith@example.com.au", True), ("a@b.c", False), ("no-at.example.com", False),
    ("a b@c.com", False), ("a@b@c.com", False), ("a@b.com\n", False), ("a @b.com", False),
])
def test_email_rule(email, ok):
    errs = validate_section(section("applicant.personal", {**PERSONAL_OK, "email": email}))
    assert errs == ([] if ok else ["applicant.personal: email is invalid"])


# ── mask_pii ─────────────────────────────────────────────────────────────────
def test_mask_strings_keep_first_and_last_char():
    assert mask_pii({"firstName": "Jane", "email": "j@x.io"}) == {"firstName": "J•••e", "email": "j•••o"}


def test_mask_short_strings():
    assert mask_pii({"firstName": "Jo", "lastName": "J", "tfn": ""}) == {"firstName": "••", "lastName": "••", "tfn": "••"}


def test_mask_non_string_pii_redacted_and_null_kept():
    got = mask_pii({"addresses": [{"formatted": "x"}], "partner": {"firstName": "A"}, "vin": 12345, "mobile": None, "registration": False})
    assert got == {"addresses": "[redacted]", "partner": "[redacted]", "vin": "[redacted]", "mobile": None, "registration": "[redacted]"}


def test_mask_recurses_into_nested_objects_and_arrays():
    payload = {"key": "applicant.employment", "data": {"employments": [{"employerName": "ACME", "employerPhone": "+61731234567"}]}}
    assert mask_pii(payload) == {"key": "applicant.employment", "data": {"employments": [{"employerName": "ACME", "employerPhone": "+•••7"}]}}


def test_mask_leaves_non_pii_and_primitives_alone():
    assert mask_pii("Jane") == "Jane"
    assert mask_pii(5) == 5
    assert mask_pii(None) is None
    assert mask_pii([{"amount": 10, "email": "ab"}]) == [{"amount": 10, "email": "••"}]


def test_mask_depth_limit():
    deep: dict = {"email": "secret@x.com"}
    for _ in range(9):
        deep = {"next": deep}
    masked = mask_pii(deep)
    cur = masked
    for _ in range(9):
        cur = cur["next"]
    assert cur == {"email": "secret@x.com"}  # depth > 8 returned untouched
    shallow = mask_pii({"a": {"b": {"email": "secret@x.com"}}})
    assert shallow == {"a": {"b": {"email": "s•••m"}}}


def test_mask_uses_utf16_code_units_like_js():
    # '😀' is two UTF-16 code units, so JS sees length 2 → '••'
    assert mask_pii({"firstName": "😀"}) == {"firstName": "••"}


def test_mask_does_not_mutate_input():
    src = {"firstName": "Jane", "nested": {"email": "jane@x.io"}}
    mask_pii(src)
    assert src == {"firstName": "Jane", "nested": {"email": "jane@x.io"}}


def test_pii_paths_list():
    assert "tfn" in PII_PATHS and "parties" in PII_PATHS and "middleName" in PII_PATHS and len(PII_PATHS) == 15
