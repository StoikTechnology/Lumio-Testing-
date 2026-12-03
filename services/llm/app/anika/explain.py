"""
Anika's plain English explanations for customers (Anika Live, Your matches, repayment
estimates). The model may only use the facts it is given; the reply is screened for
phrases that would breach responsible lending or misleading conduct expectations and,
if any appear, replaced with the deterministic template. Every reply then passes through
`voice.sanitise`, so no dash or hyphen reaches the customer (docs/CONTENT_STYLE.md).
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from pathlib import Path
from typing import Any, Literal

from app.anika.voice import sanitise
from app.config import get_settings
from app.providers.base import Provider, ProviderError

log = logging.getLogger("anika.explain")

PROMPT = (Path(__file__).resolve().parents[1] / "prompts" / "anika_explain.md").read_text()
BANNED = re.compile(
    r"\b(guarantee[ds]?|pre[\s\u2010\u2011-]?approv(?:ed|al)|you('| a)re approved|approved for|instant(?:ly)? approv\w*|definitely"
    r"|risk[\s\u2010\u2011-]free|no credit check)\b",
    re.I,
)
Topic = Literal["matches", "repayment", "next-steps"]

DISCLAIMER = (
    "These are estimates, not an offer or approval. The lender confirms your rate after assessing your full application and documents."
)
COMPARISON = "A comparison rate is true only for the example given and may not include all fees and charges."


def _weekly(x: Any) -> str | None:
    try:
        return f"${float(x):,.0f}"
    except (TypeError, ValueError):
        return None


def template(topic: Topic, facts: dict[str, Any]) -> str:
    lenders = facts.get("lenders") or []
    if topic == "matches" and lenders:
        top = lenders[0]
        comp = f" (comparison rate {top.get('comparisonRate')}% p.a.)" if top.get("comparisonRate") else ""
        weekly = _weekly(top.get("weeklyRepayment"))
        line = (
            f"Based on what you've told me so far, {top.get('name')} is your top match. I estimate about "
            f"{top.get('rate')}% p.a.{comp}" + (f", or about {weekly} a week." if weekly else ".")
        )
        others = len(lenders) - 1
        more = f" I also found {others} other option{'s' if others != 1 else ''} for you." if others else ""
        return sanitise(f"{line}{more} {DISCLAIMER} {COMPARISON}")
    if topic == "repayment":
        weekly, term = _weekly(facts.get("weeklyRepayment")), facts.get("termMonths")
        over = f" over {term} months" if term else ""
        line = (
            f"Your estimated repayment is about {weekly} a week{over}, including the fees we know about."
            if weekly
            else f"Your estimated repayment{over} is shown on screen. It includes the fees we know about."
        )
        return sanitise(f"{line} {DISCLAIMER} {COMPARISON}")
    return (
        "Next, upload the documents we ask for and finish the remaining steps. Once everything is in, your lender "
        f"will assess your application and confirm your final rate. {DISCLAIMER}"
    )


async def explain(topic: Topic, facts: dict[str, Any], provider: Provider | None, max_words: int = 90) -> dict[str, Any]:
    fallback = {"text": template(topic, facts), "method": "template"}
    if provider is None:
        return fallback
    s = get_settings()
    system = PROMPT.replace("{max_words}", str(max_words))
    try:
        # Overall deadline (LLM_EXPLAIN_DEADLINE_S, below the core API's 30 s wait), retries included.
        async with asyncio.timeout(s.llm_explain_deadline_s):
            text = await provider.explain(
                system, json.dumps({"topic": topic, **facts}, default=str)[:8000], max_tokens=s.llm_explain_max_tokens
            )
    except ProviderError:
        return fallback
    except TimeoutError:
        log.warning("explain exceeded the %gs deadline; cancelled, using the template", s.llm_explain_deadline_s)
        return fallback
    except Exception as e:  # unexpected provider bug — the customer still gets the template
        log.warning("explain failed unexpectedly: %s", type(e).__name__)
        return fallback
    if not text or BANNED.search(text):
        return {**fallback, "screened": bool(text)}
    text = sanitise(text)  # safety net: the prompt already asks for no dashes or hyphens
    if not text or BANNED.search(text):
        return {**fallback, "screened": True}
    if "estimate" not in text.lower():
        text = f"{text} {DISCLAIMER}"
    return {"text": text, "method": "llm", "model": getattr(provider, "explain_model", provider.model)}
