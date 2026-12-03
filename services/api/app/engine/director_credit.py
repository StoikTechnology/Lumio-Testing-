"""Declared director scores for preliminary commercial policy screening."""

def director_credit_indication(state):
    rows = state.get("directorCreditProfiles")
    if not isinstance(rows, list):
        rows = []
    required = [
        row for row in state.get("directors", [])
        if isinstance(row, dict) and (row.get("guarantor") or row.get("isApplicant"))
    ]
    scores = [row.get("score") if isinstance(row, dict) else None for row in rows]
    valid = [score for score in scores if type(score) in (int, float)
             and 0 <= score <= 1200 and int(score) == score]
    complete = bool(scores) and len(valid) == len(scores) and len(rows) >= len(required)
    return {
        "source": "self_reported_equifax_director",
        "verified": False,
        "complete": complete,
        "declaredCount": len(rows),
        "requiredCount": max(len(required), len(rows)),
        "missingCount": max(len(required), len(rows)) - len(valid),
        "lowestScore": min(valid) if complete else None,
        "additionalLowestScore": min(scores[1:]) if complete and len(scores) > 1 else None,
    }
