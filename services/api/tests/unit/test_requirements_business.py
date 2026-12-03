"""Business and Directors rules (BZ-2, BZ-3, DS-10): the same labels as apps/web/src/validations/screenRequirements.ts
(apps/web/tests/web.test.ts asserts the same cases on the browser copy)."""

from __future__ import annotations

from app.validation.requirements import missing_for

BIZ = {"abn": "51824753556", "entityName": "Harbourline Pty Ltd", "structure": "company", "address": "12 Wharf Street", "state": "QLD", "postcode": "4008", "industryCode": "I"}
DANA = {"id": "a", "name": "Dana Walker", "shareholding": 60, "isApplicant": True}


def labels(screen: str, state: dict) -> list[str]:
    return [m["label"] for m in missing_for(screen, state, None)]


def test_business_requires_address_and_industry():
    assert labels("business", {"business": {}}) == [
        "Look up your ABN or enter your business details",
        "Choose your business structure",
        "Enter the business street address",
        "Choose the state the business is in",
        "Enter the business postcode",
        "Choose the industry the business is in",
    ]
    assert labels("business", {"business": BIZ}) == []
    assert labels("business", {"business": {**BIZ, "abn": "51 824 753 556", "lookupSource": "manual"}}) == []
    assert len(labels("business", {"business": {**BIZ, "abn": "51824753557"}})) == 1
    assert len(labels("business", {"business": {**BIZ, "address": " ", "postcode": "400"}})) == 2
    assert labels("business", {"business": {**BIZ, "industryCode": ""}}) == ["Choose the industry the business is in"]


def test_directors_names_applicant_and_shareholdings():
    assert labels("directors", {"directors": []}) == ["Add each director, partner or owner of the business"]
    company = {"business": {"structure": "company"}}
    assert labels("directors", {**company, "directors": [DANA, {"id": "b", "name": "", "shareholding": None}]}) == [
        "Person 2: enter their full legal name",
        "Person 2: enter their shareholding, or 0 if none",
    ]
    assert labels("directors", {**company, "directors": [DANA, {"id": "b", "name": "Mia Chen", "shareholding": "30"}]}) == [
        "Make the shareholdings add up to 100%"
    ]
    assert labels("directors", {**company, "directors": [DANA, {"id": "b", "name": "Mia Chen", "shareholding": "40"}]}) == []
    sole = {"business": {"structure": "sole"}, "directors": [{**DANA, "shareholding": None, "isApplicant": False}]}
    assert labels("directors", sole) == ["Choose which person is you"]
