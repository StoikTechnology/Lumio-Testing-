"""
Lumio Finance's customer voice, as a last safety net on text the customer reads.

The prompts ask the model to follow docs/CONTENT_STYLE.md (no dashes or hyphens, among other
rules), but a model can still slip. `sanitise()` rewrites any dash or hyphen left in a reply with
ordinary punctuation, so the customer never sees one:

* ranges: "5.95–26.95%", "$450 - $1,990", "1-7 years" → "5.95 to 26.95%", "$450 to $1,990", "1 to 7 years"
* a dash joining two ideas: "Good news — it fits" → "Good news, it fits"
* hyphenated words: "full-time", "pre-approval" → "full time", "pre approval"
* list bullets ("- item") → the item; ISO dates ("2026-10-12") → "12 October 2026"
* a minus sign before an amount ("−$50") → "minus $50"

Company names that the owner spells with a hyphen (for example Mercedes-Benz) are kept.
"""

from __future__ import annotations

import re

# Spelled with a hyphen by their owners (same allow list as apps/web/scripts/content/extract.ts).
PROPER_NAMES = ("Mercedes-Benz", "Rolls-Royce", "Harley-Davidson", "Coca-Cola")

DASHES = "‐‑‒–—―−"  # hyphen, non-breaking hyphen, figure, en, em, bar, minus
_D = f"[{DASHES}-]"
DASH_RE = re.compile(rf"[{DASHES}]|\s-\s|[A-Za-z]-[A-Za-z]")
"""The rule the content lint applies (any typographic dash, a spaced hyphen, or a hyphenated word)."""

_NUM = r"\$?\d[\d,]*(?:\.\d+)?%?[km]?"
_RANGE = re.compile(rf"({_NUM})\s*{_D}\s*(?=\$?\d)")
_MINUS = re.compile(r"(^|[\s(])[−-](?=\$?\d)")
_BULLET = re.compile(rf"(?m)^\s*{_D}\s+")
_JOIN = re.compile(rf"\s*[{DASHES}]+\s*|\s+-{{1,2}}\s+")
_HYPHEN = "[\u2010\u2011-]"
_WORD = re.compile(rf"(?<=[A-Za-z0-9]){_HYPHEN}(?=[A-Za-z])|(?<=[A-Za-z]){_HYPHEN}(?=[0-9])")
_EN_RANGE = re.compile(r"(?<=\w)\u2013(?=\w)")  # "Monday–Friday"
_ISO_DATE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def _date(m: re.Match[str]) -> str:
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    return f"{d} {_MONTHS[mo - 1]} {y}" if 1 <= mo <= 12 and 1 <= d <= 31 else m.group(0).replace("-", "/")


def has_dash(text: str) -> bool:
    t = text
    for name in PROPER_NAMES:
        t = t.replace(name, "")
    return bool(DASH_RE.search(t))


def sanitise(text: str) -> str:
    """Replace every dash or hyphen in customer text with proper punctuation."""
    if not text:
        return text
    keep = {f"\x00{i}\x00": name for i, name in enumerate(PROPER_NAMES)}
    for token, name in keep.items():
        text = text.replace(name, token)

    text = _BULLET.sub("", text)
    text = _ISO_DATE.sub(_date, text)
    text = _RANGE.sub(r"\1 to ", text)
    text = _MINUS.sub(r"\1minus ", text)
    text = _WORD.sub(" ", text)
    text = _EN_RANGE.sub(" to ", text)
    text = _JOIN.sub(", ", text)

    # Tidy what the replacements can leave behind.
    text = re.sub(r",\s*([,.;:!?])", r"\1", text)  # ", ." → "."
    text = re.sub(r"([;:!?])\s*,", r"\1", text)  # "! ," → "!" (not "p.a.," which is correct)
    text = re.sub(r"^\s*,\s*", "", text)
    text = re.sub(r"\s*,\s*$", "", text)
    text = re.sub(r"[ \t]{2,}", " ", text).strip()

    for token, name in keep.items():
        text = text.replace(token, name)
    return text
