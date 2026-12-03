"""
Rules-based payslip parser, ported from the v1.0.0 browser parser (now retired) and
held to its frozen outputs in contracts/fixtures/payslips.json. Used as the fallback when no
LLM is configured or reachable, and as an independent cross-check of the LLM's figures.

Handles common Australian layouts (Xero, MYOB, KeyPay/Employment Hero, ADP, Deputy).
Dates are returned as 'YYYY-MM-DD' strings (calendar dates, wire format).
"""

from __future__ import annotations

import math
import re
from datetime import datetime, timedelta
from typing import Any

# JS regexes are ASCII for \d, so digits are spelled [0-9].
MONEY = re.compile(r"-?\$?\s?[0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})|-?\$?\s?[0-9]+\.[0-9]{2}")
DATE = re.compile(
    r"([0-9]{1,2})[/.-]([0-9]{1,2})[/.-]([0-9]{2,4})|([0-9]{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+([0-9]{4})",
    re.I,
)
MONTHS = {"jan": 0, "feb": 1, "mar": 2, "apr": 3, "may": 4, "jun": 5, "jul": 6, "aug": 7, "sep": 8, "oct": 9, "nov": 10, "dec": 11}
BASE_RE = re.compile(r"\b(ordinary|base|normal|salary|wages?)\b", re.I)
EXTRA_RE = re.compile(r"\b(overtime|o/t|penalty|allowance|bonus|commission|shift|loading|incentive)\b", re.I)
EXCLUDE_EARN_RE = re.compile(r"\b(gross|net|tax|payg|super|deduction|total|ytd|leave balance)\b", re.I)
JS_WS = "\t\n\v\f\r                  　﻿"
_FLOAT_PREFIX = re.compile(r"^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?")


def _js_round(x: float) -> int:
    f = math.floor(x)
    return int(f + 1 if x - f >= 0.5 else f)


def _to_num(s: str) -> float:
    """parseFloat(String(s).replace(/[$,\\s]/g, ''))"""
    t = re.sub(r"[$,\s]", "", s)
    m = _FLOAT_PREFIX.match(t)
    return float(m.group(0)) if m else math.nan


def _num(v: float) -> float | int:
    return int(v) if float(v).is_integer() and abs(v) < 2**53 else v


def _js_date(y: int, m0: int, d: int) -> datetime | None:
    """new Date(y, m0, d) with JS month/day overflow."""
    try:
        yy, mm = y + m0 // 12, m0 % 12
        return datetime(yy, mm + 1, 1) + timedelta(days=d - 1)
    except (ValueError, OverflowError):
        return None


def _parse_dates(s: str) -> list[datetime]:
    out = []
    for m in DATE.finditer(s):
        if m.group(1):
            y = 2000 + int(m.group(3)) if len(m.group(3)) == 2 else int(m.group(3))
            d = _js_date(y, int(m.group(2)) - 1, int(m.group(1)))
        else:
            d = _js_date(int(m.group(6)), MONTHS[m.group(5)[:3].lower()], int(m.group(4)))
        if d is not None:
            out.append(d)
    return out


def _money_in(line: str) -> list[float]:
    return [n for n in (_to_num(x) for x in MONEY.findall(line)) if math.isfinite(n)]


def _find_amounts(lines: list[str], rx: re.Pattern[str]) -> dict[str, Any] | None:
    for line in lines:
        if rx.search(line):
            nums = _money_in(line)
            if nums:
                return {"line": line, "nums": nums}
    return None


def _iso(d: datetime) -> str:
    return d.strftime("%Y-%m-%d")


def parse_payslip_text(raw_text: str, file_name: str = "") -> dict[str, Any]:
    text = raw_text.replace("\r", "")
    lines = [ln for ln in (re.sub(r"\s+", " ", x).strip(JS_WS) for x in text.split("\n")) if ln]
    all_text = "\n".join(lines)
    fields: dict[str, Any] = {}
    conf: dict[str, float] = {}
    dates: dict[str, datetime] = {}

    # ── Employer
    emp_label = re.search(r"(?:employer|company|business name)\s*[:-]\s*(.+)", all_text, re.I)
    emp_entity = next(
        (
            ln
            for ln in lines
            if re.search(r"\b(pty\.?\s*ltd|limited|ltd|pty|inc\.?|group|holdings|trust)\b", ln, re.I)
            and not re.search(r"employee", ln, re.I)
        ),
        None,
    )
    if emp_label:
        fields["employer"] = re.sub(r"\s*ABN.*$", "", emp_label.group(1), flags=re.I).strip(JS_WS)
        conf["employer"] = 0.95
    elif emp_entity:
        fields["employer"] = re.sub(r"\s*ABN.*$", "", emp_entity, flags=re.I).strip(JS_WS)
        conf["employer"] = 0.85

    abn = re.search(r"ABN\s*[:-]?\s*([0-9]{2}\s?[0-9]{3}\s?[0-9]{3}\s?[0-9]{3})", all_text, re.I)
    if abn:
        fields["abn"] = re.sub(r"\s", "", abn.group(1))
        conf["abn"] = 0.95

    # ── Employee
    for ln in lines:
        m = re.search(
            r"(?:^|\s)(?:employee(?:\s+name)?|name|pay\s+to)\s*[:-]\s*([A-Za-z][A-Za-z'-]+(?: [A-Za-z][A-Za-z'-]+){1,3}?)(?=\s{2,}|\s+employee\b|\s*$)",
            ln,
            re.I,
        )
        if m and not re.search(r"\bid\b|number", m.group(1), re.I):
            fields["employeeName"] = m.group(1).strip(JS_WS)
            conf["employeeName"] = 0.9
            break

    # ── Dates & frequency
    period_line = next((ln for ln in lines if re.search(r"pay\s*period|period\s*(?:start|from|ending)|for the period", ln, re.I)), None)
    period_dates = _parse_dates(period_line) if period_line else []
    if len(period_dates) >= 2:
        dates["periodStart"], dates["periodEnd"] = period_dates[0], period_dates[1]
        conf["period"] = 0.9
    pay_line = next((ln for ln in lines if re.search(r"pay(?:ment)?\s*date|date\s*paid|paid\s*on", ln, re.I)), None)
    pay_dates = (
        _parse_dates(re.sub(r".*?(pay(?:ment)?\s*date|date\s*paid|paid\s*on)", "", pay_line, count=1, flags=re.I)) if pay_line else []
    )
    if pay_dates:
        dates["payDate"] = pay_dates[0]
        conf["payDate"] = 0.9
    elif "periodEnd" in dates:
        dates["payDate"] = dates["periodEnd"]
        conf["payDate"] = 0.6

    freq_word = re.search(r"\b(weekly|fortnightly|bi-?weekly|monthly|semi-?monthly)\b", all_text, re.I)
    if freq_word:
        w = freq_word.group(1).lower().replace("-", "", 1)
        fields["frequency"] = "fortnightly" if w == "biweekly" else "monthly" if w == "semimonthly" else w
        conf["frequency"] = 0.95
    elif "periodStart" in dates and "periodEnd" in dates:
        days = _js_round((dates["periodEnd"] - dates["periodStart"]).total_seconds() / 86400) + 1
        fields["frequency"] = "weekly" if days <= 8 else "fortnightly" if days <= 16 else "monthly"
        conf["frequency"] = 0.8
    for k in ("periodStart", "periodEnd", "payDate"):
        if k in dates:
            fields[k] = dates[k]

    # ── Money lines
    gross = _find_amounts(lines, re.compile(r"\b(gross(?: pay| earnings| wages)?|total earnings|total gross)\b", re.I))
    if gross:
        fields["grossThisPeriod"] = gross["nums"][0]
        if len(gross["nums"]) > 1:
            fields["ytdGross"] = gross["nums"][-1]
        conf["grossThisPeriod"] = 0.93
        if fields.get("ytdGross"):
            conf["ytdGross"] = 0.88
    net = _find_amounts(lines, re.compile(r"\b(net pay|net amount|take home|net wages|amount paid)\b", re.I))
    if net:
        fields["netThisPeriod"] = net["nums"][0]
        conf["netThisPeriod"] = 0.9
    tax = _find_amounts(lines, re.compile(r"\b(payg|tax withheld|income tax|withholding)\b", re.I))
    if tax:
        fields["taxThisPeriod"] = abs(tax["nums"][0])
        conf["taxThisPeriod"] = 0.85
    sup = _find_amounts(lines, re.compile(r"\b(super(?:annuation)?|sgc)\b", re.I))
    if sup:
        n = sup["nums"]
        fields["superThisPeriod"] = abs(n[len(n) - 2 if len(n) > 2 else 0])
        conf["superThisPeriod"] = 0.75
    if not fields.get("ytdGross"):
        ytd = _find_amounts(lines, re.compile(r"\bytd\b.*\bgross|gross\b.*\bytd\b|year to date", re.I))
        if ytd:
            fields["ytdGross"] = ytd["nums"][-1]
            conf["ytdGross"] = 0.75

    # ── Earnings split: base vs variable
    base = extra = 0.0
    earnings = []
    for ln in lines:
        if EXCLUDE_EARN_RE.search(ln):
            continue
        nums = _money_in(ln)
        if not nums:
            continue
        this_pay = nums[-2] if len(nums) >= 4 else nums[1] if len(nums) == 3 else nums[0]
        if BASE_RE.search(ln):
            base += this_pay
            earnings.append({"line": ln, "kind": "base", "amount": _num(this_pay)})
        elif EXTRA_RE.search(ln):
            extra += this_pay
            earnings.append({"line": ln, "kind": "variable", "amount": _num(this_pay)})
    if base or extra:
        fields["baseThisPeriod"] = _js_round(base * 100) / 100
        fields["variableThisPeriod"] = _js_round(extra * 100) / 100
        conf["split"] = 0.8
    if not fields.get("grossThisPeriod") and (base or extra):
        fields["grossThisPeriod"] = base + extra
        conf["grossThisPeriod"] = 0.7
    if fields.get("grossThisPeriod") and not fields.get("baseThisPeriod"):
        fields["baseThisPeriod"] = fields["grossThisPeriod"]
        fields["variableThisPeriod"] = 0
        conf["split"] = 0.5

    hourly = re.search(r"(?:hourly rate|rate)\s*[:-]?\s*\$?([0-9]{2,3}\.[0-9]{2})", all_text, re.I)
    if hourly:
        fields["hourlyRate"] = _to_num(hourly.group(1))
    basis = re.search(r"\b(full[-\s]?time|part[-\s]?time|casual|permanent|contract)\b", all_text, re.I)
    if basis:
        fields["employmentBasis"] = re.sub(r"\s", "-", basis.group(1).lower(), count=1)

    # ── Sanity checks
    warnings = []
    g, nt, tx = fields.get("grossThisPeriod"), fields.get("netThisPeriod"), fields.get("taxThisPeriod")
    if g and nt and nt > g:
        warnings.append("Net pay exceeds gross pay")
    if g and nt and tx and abs(g - tx - nt) > g * 0.25:
        warnings.append("Gross − tax does not reconcile to net (other deductions?)")
    if fields.get("ytdGross") and g and fields["ytdGross"] < g:
        warnings.append("YTD gross is lower than this period gross")

    missing = [k for k in ("employer", "grossThisPeriod", "frequency", "payDate") if k not in fields]
    vals = list(conf.values())
    confidence = _js_round((sum(vals) / len(vals)) * (1 - len(missing) * 0.15) * 100) if vals else 0
    for k in ("periodStart", "periodEnd", "payDate"):
        if k in fields:
            fields[k] = _iso(fields[k])
    fields = {k: (_num(v) if isinstance(v, float) else v) for k, v in fields.items()}
    return {
        "fileName": file_name,
        "status": "extracted" if len(missing) <= 1 and fields.get("grossThisPeriod") else "needs_review",
        "fields": fields,
        "fieldConfidence": conf,
        "confidence": max(0, confidence),
        "missing": missing,
        "warnings": warnings,
        "earnings": earnings,
        "method": "text-parser",
    }
