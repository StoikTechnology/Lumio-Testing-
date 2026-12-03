"""
ABN helpers with no I/O: the `lookupSource` values the server sets and the DEV-ONLY register of
the four FICTIONAL demo businesses the web's demo lookup offers (apps/web/src/services/abnLookup.ts).

app/services/abr.py decides when the demo register may be consulted (development / test without
ABR_GUID, never staging or production); the in-browser demo runtime (app/demo) always uses it.
"""

from __future__ import annotations

import re
from typing import Any

# lookupSource values set by the server (the browser's value is always replaced):
VERIFIED_ABR = "abr"  # confirmed on the live ABR
VERIFIED_DEMO = "demo"  # development only: fictional demo register
UNVERIFIED = "unverified"  # ABR unavailable / not configured / ABN not found


def clean(abn: Any) -> str:
    return re.sub(r"\D", "", str(abn or ""))


# DEV-ONLY: the fictional businesses in the web's demo register (never used in production).
_DEMO: dict[str, dict[str, Any]] = {
    "10612345678": {"entityName": "HARBOURLINE LOGISTICS PTY LTD", "entityType": "Australian Private Company", "acn": "612345678",
                    "abnStatus": "Active", "abnRegisteredFrom": "2019-03-14", "gstRegisteredFrom": "2019-04-01"},
    "90709876540": {"entityName": "GREENFIELD EARTHWORKS PTY LTD", "entityType": "Australian Private Company", "acn": "709876540",
                    "abnStatus": "Active", "abnRegisteredFrom": "2024-11-04", "gstRegisteredFrom": "2024-12-01"},
    "71424242428": {"entityName": "BRIGHTWAVE HOLDINGS PTY LTD", "entityType": "Australian Private Company", "acn": "424242428",
                    "abnStatus": "Active", "abnRegisteredFrom": "2016-08-22", "gstRegisteredFrom": "2016-08-22"},
    "62555000111": {"entityName": "NGUYEN, LINH", "entityType": "Individual/Sole Trader", "acn": "",
                    "abnStatus": "Active", "abnRegisteredFrom": "2021-05-10", "gstRegisteredFrom": ""},
}  # fmt: skip


def demo_facts(abn: Any) -> dict[str, Any] | None:
    """Verified facts from the fictional demo register (lookupSource "demo"), or None when the ABN isn't in it."""
    n = clean(abn)
    demo = _DEMO.get(n)
    return None if demo is None else {**demo, "abn": n, "gstRegistered": bool(demo["gstRegisteredFrom"]), "lookupSource": VERIFIED_DEMO}
