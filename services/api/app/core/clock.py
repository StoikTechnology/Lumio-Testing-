"""Time. The engines work in naive local wall-clock time (see app/engine/dates.py)."""

from __future__ import annotations

import os
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from .config import get_settings


def utcnow() -> datetime:
    return datetime.now(UTC)


def engine_now() -> datetime:
    """'Now' for the engines: Australian wall-clock time, naive.

    Tests pin it with LUMIO_ENGINE_NOW (ISO date-time) so the frozen fixtures (payslip recency, ABN age)
    don't drift with the calendar. Only the test environment honours it."""
    pinned = os.environ.get("LUMIO_ENGINE_NOW")
    if pinned and get_settings().environment == "test":
        return datetime.fromisoformat(pinned).replace(tzinfo=None)
    return datetime.now(ZoneInfo(get_settings().timezone)).replace(tzinfo=None)
