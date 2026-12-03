"""Named behaviour checks for the rules parser (carried over from the retired browser engine tests)."""

from app.extract.rules import parse_payslip_text

SLIP = """ACME Logistics Pty Ltd  ABN 12 345 678 901
Employee: Jane Smith  Employee ID: 10234
Employment Type: Full-time  Pay Frequency: Fortnightly
Pay Period: 31/08/2026 - 13/09/2026  Pay Date: 17/09/2026
Earnings  Hours  Rate  This Pay  YTD
Ordinary Hours  76.00  42.50  3,230.00  16,150.00
Overtime 1.5x  4.00  63.75  255.00  765.00
Gross Pay  3,485.00  17,425.00
PAYG Tax Withheld  720.00  3,600.00
Net Pay  2,765.00"""


def test_extracts_employer_name_cycle_gross_and_ytd():
    p = parse_payslip_text(SLIP)
    f = p["fields"]
    assert p["status"] == "extracted"
    assert f["employer"] == "ACME Logistics Pty Ltd"
    assert f["employeeName"] == "Jane Smith"
    assert f["frequency"] == "fortnightly"
    assert f["grossThisPeriod"] == 3485
    assert f["ytdGross"] == 17425


def test_splits_base_and_overtime():
    f = parse_payslip_text(SLIP)["fields"]
    assert f["baseThisPeriod"] == 3230
    assert f["variableThisPeriod"] == 255
