"""
Dates the way the original v1.0.0 JavaScript engines saw them (the engines now run only here).

A JS Date is represented as a naive `datetime` in the engine's local time
zone. The API passes `now` as Australia/Sydney wall-clock time; the parity
fixtures are generated with TZ=UTC, so there local time == UTC.

    'YYYY-MM-DD'          -> local midnight (a calendar date, never shifted)
    ISO-8601 with time    -> that instant, converted to local (UTC) naive
    datetime              -> itself
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta
from typing import Any

_DATE_ONLY = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")


def as_date(v: Any) -> datetime | None:
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        return v.replace(tzinfo=None) if v.tzinfo is None else v.astimezone(UTC).replace(tzinfo=None)
    if isinstance(v, date):
        return datetime(v.year, v.month, v.day)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return datetime(1970, 1, 1) + timedelta(milliseconds=v)
    if isinstance(v, str):
        m = _DATE_ONLY.match(v)
        if m:
            try:
                return datetime(int(m[1]), int(m[2]), int(m[3]))
            except ValueError:
                return None
        try:
            d = datetime.fromisoformat(v.replace("Z", "+00:00"))
        except ValueError:
            return None
        return d.astimezone(UTC).replace(tzinfo=None) if d.tzinfo else d
    return None


def js_date(year: int, month0: int, day: int = 1, hours: int = 0, minutes: int = 0) -> datetime:
    """new Date(y, m, d) — month is 0-based and both month and day overflow like JS."""
    y = year + month0 // 12
    m = month0 % 12
    return datetime(y, m + 1, 1, hours, minutes) + timedelta(days=day - 1)


def ms(d: datetime) -> float:
    """date.getTime() (milliseconds since the epoch, local treated as UTC)."""
    return (d - datetime(1970, 1, 1)).total_seconds() * 1000


def diff_ms(a: datetime, b: datetime) -> float:
    """a - b for two JS Dates."""
    return (a - b).total_seconds() * 1000


def to_iso(d: datetime) -> str:
    """date.toISOString() (local == UTC here)."""
    return d.strftime("%Y-%m-%dT%H:%M:%S.") + f"{d.microsecond // 1000:03d}Z"


def get_month(d: datetime) -> int:
    """date.getMonth() — 0-based."""
    return d.month - 1
