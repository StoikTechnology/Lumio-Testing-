"""Address search (Google Places API New), proxied so the key never reaches the browser. No sign in needed."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request
from fastapi.exceptions import RequestValidationError

from app.api.deps import client_ip
from app.api.schemas.lookup import Address, AddressDetails, AddressSuggestion, AddressSuggestions
from app.services import address_lookup as lookup

router = APIRouter(prefix="/v1/lookup", tags=["lookup"])

SessionToken = Annotated[str | None, Query(pattern=lookup.SESSION_PATTERN, description="Places session token (one per address search)")]


@router.get("/address", response_model=AddressSuggestions)
async def suggest_address(request: Request, q: str, session: SessionToken = None) -> AddressSuggestions:
    """Up to 6 Australian address suggestions. Fewer than 3 characters answers no suggestions."""
    text = lookup.normalize(q)
    if len(text) > lookup.MAX_QUERY:
        raise RequestValidationError([{"loc": ("query", "q"), "msg": f"At most {lookup.MAX_QUERY} characters", "type": "string_too_long"}])
    if len(text) < lookup.MIN_QUERY:
        return AddressSuggestions(suggestions=[])
    await lookup.check_rate("suggest", client_ip(request))
    found = await lookup.suggest(text, session)
    return AddressSuggestions(suggestions=[AddressSuggestion(**s) for s in found])


@router.get("/address/{place_id}", response_model=AddressDetails)
async def get_address(
    request: Request, place_id: Annotated[str, Path(pattern=lookup.PLACE_ID_PATTERN)], session: SessionToken = None
) -> AddressDetails:
    """The chosen suggestion as address parts (unit, street, suburb, state, postcode, coordinates)."""
    await lookup.check_rate("details", client_ip(request))
    return AddressDetails(address=Address(**await lookup.details(place_id, session)))
