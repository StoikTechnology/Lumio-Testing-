"""The credit-queue stages and transitions (app/services/workflow.py), with no database access —
also used by the in-browser demo runtime (app/demo). `workflow_view` / `enter_queue` take any
object with the Application workflow attributes (stage, stage_changed_at, assignee, assigned_at)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

STAGES = ("new", "in_review", "more_info", "approved", "declined", "settled", "withdrawn")
FINAL = frozenset({"declined", "settled", "withdrawn"})
TRANSITIONS: dict[str, frozenset[str]] = {
    "new": frozenset({"in_review", "withdrawn"}),
    "in_review": frozenset({"more_info", "approved", "declined", "withdrawn"}),
    "more_info": frozenset({"in_review", "withdrawn"}),
    "approved": frozenset({"settled", "withdrawn"}),
    "declined": frozenset(),
    "settled": frozenset(),
    "withdrawn": frozenset(),
}
MANAGER_STAGES = frozenset({"approved", "declined", "settled"})


def workflow_view(app: Any) -> dict[str, Any]:
    return {
        "stage": app.stage,
        "stageChangedAt": app.stage_changed_at.isoformat() if app.stage_changed_at else None,
        "assignee": app.assignee,
        "assignedAt": app.assigned_at.isoformat() if app.assigned_at else None,
        "allowedStages": sorted(TRANSITIONS.get(app.stage or "", frozenset())),
    }


def enter_queue(app: Any, now: datetime) -> None:
    """Called on submit: the application joins the credit queue."""
    app.stage, app.stage_changed_at = "new", now
