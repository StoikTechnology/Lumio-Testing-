"""Responses for app/api/v1/estimate.py (and the customer assessment shared with applications).

`CustomerAssessment` is journey.customer_view (app/services/customer_view.py): the only part
of an engine result the customer's browser ever receives. The full staff assessment is
`StaffAssessResponse.assessment` (app/api/schemas/staff.py)."""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.api.schemas import Number, Out


class WhatIfPatch(Out):
    """Answers to change (journey state fields, apps/web/src/types/journey.ts); null = leave as it is."""

    loanAmount: Number | None = Field(description="Loan amount, or the purchase price for an asset loan")
    deposit: Number | None
    loanTerm: Number | None = Field(description="Loan term in months")
    jointApplicant: bool | None


class CustomerWhatIf(Out):
    """A change the customer can try when no lender fits (from the engine's what-if scenarios)."""

    id: Literal["amount", "deposit", "term", "consolidate", "joint"]
    title: str = Field(description="What to change, as a short action")
    detail: str = Field(description="Anika's explanation (never a promise)")
    lenders: int | None = Field(description="Loan options that would then fit; null when the engines can't test it yet (joint)")
    screen: str = Field(description="Screen id where the answer lives (contracts/reference-data/screens.json)")
    patch: WhatIfPatch
    consolidateDebts: bool = Field(description="Also mark the customer's debts (except home loans) to be paid out by this loan")


class CustomerRecommendation(Out):
    status: str | None = Field(description="conditional | quote | incomplete | no_match")
    headline: str | None
    suggestion: str | None
    conditions: list[str] = Field(description="Items the customer can act on (quote / incomplete only)")
    whatIfs: list[CustomerWhatIf] = Field(description="Changes that would let a lender fit (no_match only), most helpful first")


class MarketLow(Out):
    """Today's lowest published rate on our panel for this product (app/services/market_rates.py). Published
    rates are public: the lowest floor of the panel lenders' published bands, as at the matrix's sources date."""

    rate: Number = Field(description="% p.a.")
    asOf: str = Field(description="Date of the published rates (YYYY-MM-DD)")
    asOfLabel: str | None = Field(description="The same date in words")
    lenderName: str | None = Field(description="The lender that publishes it")
    summary: str = Field(description="One sentence for the customer")
    why: str = Field(description="Anika's note on why a personal estimate can be above the lowest advertised rate")


class AssessmentCounts(Out):
    panel: int = Field(description="Lender products screened")
    matches: int = Field(description="Lender products that can proceed with published pricing")
    declined: int = Field(description="Lender products outside policy as entered")
    quoteRequired: int = Field(description="Lender products that price on quote")


class CustomerLoan(Out):
    product: str | None
    productLabel: str | None
    kind: str | None
    isAsset: bool | None
    isBusiness: bool | None
    purpose: str | None
    purposeLabel: str | None
    price: Number | None
    deposit: Number | None
    amount: Number | None
    termMonths: Number | None
    secured: bool | None
    equipmentClass: str | None
    gstOnPurchase: bool | None
    balloonPct: Number | None
    balloon: Number | None
    financeStructure: str | None = Field(None, description="chattel_mortgage | finance_lease | hire_purchase (business assets)")
    vehiclePowertrain: str | None = Field(None, description="ev | phev | combustion | null (not answered)")


class JointStatus(Out):
    name: str | None
    status: str | None
    progress: Number | None


class CustomerApplicant(Out):
    name: str | None
    firstName: str | None
    lastName: str | None
    age: Number | None
    residency: str | None
    relationship: str | None
    isCouple: bool | None
    jointApplicant: bool | None
    joint: JointStatus | None
    dependants: Number | None
    livingStatus: str | None
    livingLabel: str | None
    monthsAtAddress: Number | None


class CustomerEmployment(Out):
    types: list[str] | None
    primaryType: str | None
    employer: str | None
    role: str | None
    currentTenureMonths: Number | None
    historyMonths: Number | None


class IncomeEntry(Out):
    type: str | None
    label: str | None
    amount: Number | None
    frequency: str | None
    annual: Number | None


class CustomerIncomeDeclared(Out):
    entries: list[IncomeEntry]
    declaredAnnual: Number | None


class CustomerExpenses(Out):
    declaredMonthly: Number | None
    householdMonthly: Number | None
    sharePct: Number | None
    shareBasis: str | None
    rentMonthly: Number | None
    isRenter: bool | None


class CustomerLiability(Out):
    type: str | None
    label: str | None
    lender: str | None
    balance: Number | None
    limit: Number | None
    monthly: Number | None
    rate: Number | None
    consolidate: bool | None


class CustomerProfile(Out):
    """The customer's own answers as the engines normalised them (no credit score or bank conduct)."""

    loan: CustomerLoan
    applicant: CustomerApplicant
    employment: CustomerEmployment
    income: CustomerIncomeDeclared
    expenses: CustomerExpenses
    liabilities: list[CustomerLiability]


class IncomeCheck(Out):
    id: str | None
    label: str | None
    status: str | None = Field(description="pass | warn | fail | pending | info")
    detail: str | None


class CustomerIncome(Out):
    """Payslip verification of the customer's declared income."""

    status: str | None = Field(description="unverified | verified | variance | mismatch")
    declaredWage: Number | None
    declaredAnnual: Number | None
    assessedAnnual: Number | None
    payslipAnnual: Number | None
    verifiedAnnual: Number | None
    variancePct: Number | None
    count: Number | None
    checks: list[IncomeCheck]


class CustomerServiceability(Out):
    """Household serviceability behind the headline (consumer loans)."""

    grossMonthly: Number | None
    netMonthly: Number | None
    surplus: Number | None
    surplusOk: bool = Field(description="Surplus meets the house minimum")
    dsr: Number | None
    hem: Number | None
    declaredLiving: Number | None
    livingUsed: Number | None
    commitmentsMonthly: Number | None
    debtRepayments: Number | None


class BusinessFinancials(Out):
    provided: bool | None
    turnover: Number | None
    netProfit: Number | None
    depreciation: Number | None
    interestPaid: Number | None
    addbacks: Number | None
    ebitda: Number | None
    yearsTrading: Number | None
    financialYearEnd: str | None
    basLodged: bool | str | None = Field(description="true | false | 'na' | null")
    atoDebt: Number | None
    atoPlan: bool | None
    margin: Number | None


class DirectorStatus(Out):
    id: str | None
    name: str | None
    role: str | None
    shareholding: Number | None
    guarantor: bool | None
    isApplicant: bool | None
    status: str | None = Field(description="not_started | not_sent | invited | opened | in_progress | completed")
    progress: Number | None


class CustomerBusinessProfile(Out):
    structure: str | None
    entityName: str | None
    tradingName: str | None
    abn: str | None
    abnStatus: str | None
    abnMonths: Number | None
    gstRegistered: bool | None
    gstMonths: Number | None
    lookedUp: bool | None = Field(description="ABN verified on the Australian Business Register (server-side)")
    industry: str | None
    employees: str | None
    turnoverBand: str | None
    assetsTotal: Number | None
    liabTotal: Number | None
    existingMonthly: Number | None
    refinanceBalance: Number | None
    netPosition: Number | None
    guarantors: Number | None
    profilesRequired: Number | None
    profilesComplete: Number | None
    financials: BusinessFinancials
    directors: list[DirectorStatus] = Field(description="Status only — never another director's answers")


class DocPath(Out):
    id: str | None = Field(description="low | lite | full")
    label: str | None
    evidence: list[str] | None
    why: str | None
    upgrade: str | None


class CustomerBusinessServiceability(Out):
    mode: str | None = Field(description="dscr | lowdoc | pending")
    ebitda: Number | None
    turnover: Number | None
    netMonthly: Number | None
    commitmentsMonthly: Number | None
    totalOutgoings: Number | None
    assessmentRate: Number | None
    surplus: Number | None
    dscr: Number | None
    maxLoan: Number | None
    minDscr: Number | None = Field(description="House minimum debt-service cover (published to customers)")
    dscrOk: bool
    docPath: DocPath
    lowDocReasons: list[str]


class CustomerBusiness(Out):
    profile: CustomerBusinessProfile
    svc: CustomerBusinessServiceability


class ComparisonBenchmark(Out):
    amount: Number
    months: Number


class Repayments(Out):
    weekly: Number
    fortnightly: Number
    monthly: Number


class RepaymentEstimate(Out):
    """Repayment and comparison rate shown with the legal disclosure — Anika's top predicted
    lender, or an illustrative rate before any lender can be priced (customer_view.repayment_estimate)."""

    business: bool
    secured: bool
    predicted: bool = Field(description="True when from a predicted lender offer; false = illustrative rate")
    lender: str | None
    amount: Number
    termMonths: Number | None
    rate: Number = Field(description="% p.a.")
    comp: Number | None = Field(description="Comparison rate % p.a. on the ASIC benchmark loan")
    compBench: ComparisonBenchmark
    brokerage: Number | None
    estFee: Number | None
    monthlyFee: Number | None
    balloon: Number
    repayments: Repayments = Field(description="Repayment per period, by frequency")
    termLabel: str | None = Field(description="The term as its own item: '5 years (60 months)'")
    aboveLowest: Number | None = Field(description="% p.a. above today's lowest rate (predicted estimates only)")
    lowestNote: str | None = Field(description="How the rate compares with today's lowest rate")


class CustomerLikelihood(Out):
    """Approval likelihood as the customer sees it: a band and a plain label (no percentage or basis)."""

    band: Literal["high", "medium", "low", "unlikely"]
    label: str = Field(description="Strong chance | Good chance | Possible | Less likely")


class CustomerBudget(Out):
    """How the repayment sits in the customer's own monthly budget (from their declared figures only)."""

    monthlyBalance: Number | None = Field(description="Declared monthly income left after living costs, debts and this repayment")
    status: Literal["surplus", "tight", "shortfall"] | None


LenderDecision = Literal["refer", "quote", "incomplete", "decline", "policy_review"]


class CustomerOtherOption(Out):
    """A lender on the panel that can't be priced yet, or doesn't fit as entered. Status only: no rules or reasons."""

    id: str
    displayName: str
    abbr: str | None
    logo: str | None
    logoBg: str | None
    product: str | None
    decision: LenderDecision | None = Field(description="refer | quote | incomplete | decline | policy_review")
    budget: CustomerBudget | None = None
    # A "from" price at the bottom of the lender's published rate range, when one exists.
    rate: Number | None = None
    comp: Number | None = None
    monthly: Number | None = None
    weekly: Number | None = None
    term: Number | None = None
    termLabel: str | None = None
    brokerage: Number | None = None
    estFee: Number | None = None
    monthlyFee: Number | None = None
    principal: Number | None = None
    balloon: Number | None = None
    totalCost: Number | None = None
    compBasis: str | None = None
    exitFee: str | None = None


class CustomerLiveLender(Out):
    """A potential lender in Anika Live (customer_view._live — allow-listed)."""

    id: str
    displayName: str
    product: str
    abbr: str
    logo: str | None
    logoBg: str | None
    rate: Number = Field(description="Estimated rate % p.a.")
    band: str | None = Field(description="The lender's published rate range")
    monthly: Number = Field(description="Estimated monthly repayment including account fees")
    weekly: Number = Field(description="The same repayment a week (monthly × 12 ÷ 52)")
    term: Number
    termLabel: str | None = Field(description="The term as its own item: '5 years (60 months)'")
    comp: Number | None = Field(description="Comparison rate % p.a.")
    aboveLowest: Number | None = Field(description="% p.a. above today's lowest rate on our panel")
    lowestNote: str | None = Field(description="How the rate compares with today's lowest rate")
    compBasis: str | None
    brokerage: Number | None
    estFee: Number | None
    monthlyFee: Number | None
    principal: Number
    balloon: Number
    totalCost: Number
    likelihood: CustomerLikelihood | None
    fitLabel: str | None = Field(description="Strong fit | Good fit | Partial fit")
    decision: LenderDecision | None = None
    exitFee: str | None = None
    budget: CustomerBudget | None = None


class CustomerLiveSummary(Out):
    lenders: list[CustomerLiveLender]
    otherOptions: list[CustomerOtherOption] = Field(default_factory=list, description="Panel lenders without a published price for this scenario")
    quoteOnly: list[str] = Field(description="Lenders that price on quote")
    outside: int = Field(description="Lender products that don't fit as entered")
    completeness: Number = Field(description="0–1: how much of the information the estimate is based on")


class CustomerLenderCard(Out):
    """A priced lender match on Your matches (customer_view._cards — allow-listed)."""

    id: str
    displayName: str
    abbr: str
    logo: str | None
    logoBg: str | None
    product: str
    best: bool
    rate: str = Field(description="Estimated rate, formatted")
    rateNum: Number
    comp: str = Field(description="Comparison rate, formatted")
    compNum: Number
    weekly: Number
    monthly: Number = Field(description="Monthly repayment including account fees")
    totalRepayNum: Number = Field(description="Monthly repayment including account fees, rounded to the dollar")
    term: Number
    termLabel: str | None = Field(description="The term as its own item: '5 years (60 months)'")
    aboveLowest: Number | None = Field(description="% p.a. above today's lowest rate on our panel")
    lowestNote: str | None = Field(description="How the rate compares with today's lowest rate")
    loanTerm: str
    balloon: Number
    principal: Number = Field(description="Amount financed including fees")
    totalCost: Number = Field(description="Total of repayments (estimate)")
    brokFee: str = Field(description="Brokerage fee (disclosed)")
    brokerageNum: Number
    brokerageNote: str
    estFee: str
    estFeeNum: Number | None
    monthlyFee: str
    monthlyFeeNum: Number | None
    etFee: str
    types: list[str]
    extraRepayments: str
    sla: str
    likelihood: CustomerLikelihood | None
    fitLabel: str | None
    budget: CustomerBudget | None = None
    reasons: list[str] = Field(description="Customer-safe reasons this lender suits")
    documents: list[str] = Field(description="Documents the lender will ask for")
    anikaMessage: str = Field(description="Anika's note, from customer-safe facts only")


class CustomerHeadline(Out):
    grossMonthly: Number | None
    netMonthly: Number | None
    surplus: Number | None
    dsr: Number | None
    debtRepayments: Number | None
    matches: int | None
    panel: int | None
    status: str | None = Field(description="green | amber | red | grey")


class ConsolidationDebt(Out):
    type: str = Field(description="personalloan | creditcard | bnpl")
    label: str | None
    lender: str | None
    balance: Number
    monthly: Number
    consolidate: bool


class CustomerConsolidation(Out):
    """Anika's debt consolidation calculation (personal loans for debt consolidation): app/engine/consolidation.py."""

    debts: list[ConsolidationDebt]
    count: int = Field(description="Debts being paid out")
    payout: Number = Field(description="Their balances: what the new loan pays out")
    monthlyFreed: Number = Field(description="Their monthly repayments, which stop")
    loanAmount: Number
    surplus: Number = Field(description="Loan amount above the payout")
    shortfall: Number = Field(description="Payout above the loan amount")
    requiredLoanAmount: int | None = Field(description="The loan amount that pays out the chosen debts (whole dollars)")
    surplusUse: str | None = Field(description="What the rest is for, or 'lower'")
    needsSurplusUse: bool


class CustomerAssessment(Out):
    """The customer's view of the API's decision-of-record assessment (journey.customer_view) —
    no internal policy detail: every part is an explicit allow-list (app/services/customer_view.py)."""

    ranAt: str | None = Field(description="ISO timestamp the engines ran at")
    policyVersion: str | None
    engine: Literal["python"]
    recommendation: CustomerRecommendation
    marketLow: MarketLow | None = Field(description="Today's lowest published rate on our panel for this product (null: none published)")
    live: CustomerLiveSummary | None = Field(description="Potential lenders while the journey is filled in")
    cards: list[CustomerLenderCard] | None = Field(description="Priced lender matches, best first")
    headline: CustomerHeadline | None
    noPolicy: bool | None
    counts: AssessmentCounts
    profile: CustomerProfile
    income: CustomerIncome
    serviceability: CustomerServiceability | None = Field(description="Consumer loans only")
    business: CustomerBusiness | None = Field(description="Business loans only")
    consolidation: CustomerConsolidation | None = Field(default=None, description="Personal loans for debt consolidation only")
    repayment: RepaymentEstimate | None = Field(description="Repayment / comparison-rate disclosure estimate")
