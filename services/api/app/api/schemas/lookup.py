"""Responses for app/api/v1/lookup.py."""

from __future__ import annotations

from typing import Literal

from app.api.schemas import Out


class AddressSuggestion(Out):
    id: str
    text: str
    secondary: str
    full: str


class AddressSuggestions(Out):
    provider: Literal["google"] = "google"
    suggestions: list[AddressSuggestion]


class Address(Out):
    placeId: str
    unit: str
    streetNumber: str
    route: str
    street: str
    suburb: str
    state: str
    postcode: str
    country: str
    lat: float | None
    lng: float | None
    formatted: str


class AddressDetails(Out):
    provider: Literal["google"] = "google"
    address: Address
