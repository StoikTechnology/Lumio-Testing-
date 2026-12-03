"""Default Lender Metrix scenario values (the only implementation — ported from the retired TypeScript engine/lenderMetrix/defaults.ts).

Unknown-by-default fields stay 'unknown'. Key order follows the successive Object.assign calls in the JS.
"""

from __future__ import annotations

DEFAULTS: dict = {
    "product": "car", "amount": 30000, "months": 60, "age": 32, "residency": "citizen", "housing": "owner", "postcode": "4000",
    "licence": "open", "grossIncome": 85000, "netMonthly": 5600, "expenses": 2500, "commitments": 600, "employment": "payg",
    "currentMonths": 24, "combinedMonths": 48, "businessMonths": 24, "score": 760, "illion": 720, "wisrScore": 0,
    "bankruptcy": "none", "adverse": "none", "assetAge": 2, "buildYear": 2024, "assetValue": 32000, "condition": "used",
    "odometer": 25000, "green": False, "sale": "dealer", "brokerFee": 0, "financeFees": True,
}
DEFAULTS.update({
    "libertyGrade": "unassigned", "comprehensiveScore": 0, "applyScore": 0, "latitudeEquifax": 0, "plugInElectric": "unknown",
    "gstRegistered": "unknown", "gstMonths": 0, "governmentShare": -1, "emailAvailable": "unknown", "primaryResidence": "unknown",
    "currentDays": 0, "abnMonths": 0, "latitudeAdverse": "unknown", "credit24": "unknown", "gamblingShare": -1, "payday": "unknown",
    "dishonours": "unknown", "nowCredit": "unknown", "probation": "unknown", "creditFileMonths": 0, "nowPayday": "unknown",
    "nowAsset": "vehicle", "nowFrequency": "fortnightly",
})
DEFAULTS.update({
    "separateBrokerFee": 0, "pepperTier": "unassigned", "pepperLite": "no", "equipmentClass": "primary", "visaSubclass": "unknown",
    "visaRemainingMonths": 0, "weightFit": 35, "weightCost": 25, "weightRate": 15, "weightFees": 15, "weightDocs": 10,
    "doc_id": "unknown", "doc_income": "unknown", "doc_statements": "unknown", "doc_consent": "unknown", "doc_asset": "unknown",
    "doc_insurance": "unknown", "doc_business": "unknown",
})
DEFAULTS.update({"pepperCommercialAsset": "motor", "pepperCommercialStructure": "commercialLoan"})
DEFAULTS.update({"otherUpfrontFees": 0})
DEFAULTS.update({"bfsExperianScore": 0, "bfsAssetBacked": "unknown", "bfsDepositPct": 0, "bfsPlus": "no"})
DEFAULTS.update({
    "alexSoftScore": 0, "alexHardScore": 0, "alexEnquiries": "unknown", "alexBoarding": "unknown", "alexNewFile": "unknown",
    "alexHas3MonthRHI": "unknown", "alexLoanPurpose": "unknown", "alexConsumerDebt": -1, "alexRecentPLCount": -1,
    "alexRecentPLAmount": -1, "alexSecurityType": "car", "alexPrivateUse": "unknown", "alexGlassValue": 0, "alexInvoiceBase": 0,
    "alexPurchasePrice": 0, "alexDeposit": 0, "alexNegativeEquity": -1, "alexEmployment": "profile", "alexFullFY": "unknown",
    "alexCreditIssues": "unknown", "alexCurrentArrears": "unknown", "alexGamblingNetPct": -1, "alexRegularGambling": "unknown",
    "alexCollections": "unknown", "alexSACCCount": -1, "alexVerification": "statements", "alexCCRArrears": "unknown",
    "alexMortgageMonths": 0, "alexStatementDays": 0, "alexStatementAge": -1, "alexFrequency": "monthly",
    "doc_softReport": "unknown", "doc_homeowner": "unknown", "doc_quote": "unknown",
})
