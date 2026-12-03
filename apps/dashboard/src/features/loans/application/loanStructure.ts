/**
 * Loan structures: the deal the member is applying for, and any alternative a broker proposes.
 *
 * Every figure is derived (amount financed, repayment, totals) so a proposal and the current
 * application are always compared on the same basis. Production: Product & Panel module supplies
 * PANEL_PRODUCTS and MEMBER_DEBTS comes from the Credit Assessment module (bureau + bank data).
 */
import { calcPMT } from "@/shared/lib/finance";

export type Security = "secured" | "unsecured";

export interface Debt {
  id: string;
  label: string;
  lender: string;
  kind: "credit_card" | "personal_loan" | "buy_now_pay_later";
  balance: number;
  rate: number;
  monthlyRepayment: number;
}

/** The member's other debts, as verified in their application. */
export const MEMBER_DEBTS: Debt[] = [
  { id: "anz-platinum", label: "ANZ Platinum credit card", lender: "ANZ", kind: "credit_card", balance: 18000, rate: 20.49, monthlyRepayment: 720 },
];

export interface PanelProduct {
  id: string;
  lender: string;
  product: string;
  mark: string; // single-letter badge
  colour: string;
  security: Security;
  rate: number;
  comparisonRate: number;
  establishmentFee: number;
  monthlyFee: number;
  terms: number[];
  /** Secured car loans on the panel can't take on other debts; unsecured personal loans can. */
  allowsConsolidation: boolean;
}

/** Illustrative panel rates for the preview, not live lender pricing. */
export const PANEL_PRODUCTS: PanelProduct[] = [
  { id: "pepper-car-a", lender: "Pepper Money", product: "Car Loan · Tier A", mark: "p", colour: "#C8283F", security: "secured", rate: 7.29, comparisonRate: 7.98, establishmentFee: 495, monthlyFee: 10, terms: [36, 48, 60, 72, 84], allowsConsolidation: false },
  { id: "liberty-car", lender: "Liberty Financial", product: "Secured Car Loan", mark: "L", colour: "#0F6E5A", security: "secured", rate: 6.49, comparisonRate: 7.05, establishmentFee: 395, monthlyFee: 10, terms: [36, 48, 60, 72, 84], allowsConsolidation: false },
  { id: "macquarie-car", lender: "Macquarie Bank", product: "Car Loan", mark: "M", colour: "#1F2937", security: "secured", rate: 6.99, comparisonRate: 7.41, establishmentFee: 400, monthlyFee: 8, terms: [36, 48, 60, 72, 84], allowsConsolidation: false },
  { id: "wisr-personal", lender: "Wisr Personal Loans", product: "Unsecured Personal Loan", mark: "W", colour: "#5B21B6", security: "unsecured", rate: 9.95, comparisonRate: 10.84, establishmentFee: 595, monthlyFee: 0, terms: [36, 48, 60, 72, 84], allowsConsolidation: true },
];

export interface LoanStructure {
  productId: string;
  lender: string;
  product: string;
  mark: string;
  colour: string;
  security: Security;
  vehiclePrice: number;
  deposit: number;
  establishmentFee: number;
  ppsrFee: number;
  consolidated: Debt[];
  amountFinanced: number;
  rate: number;
  comparisonRate: number;
  termMonths: number;
  balloon: number;
  monthlyAccountFee: number;
  monthlyRepayment: number;
}

export interface StructureInput {
  productId: string;
  vehiclePrice: number;
  deposit: number;
  termMonths: number;
  rate?: number;
  comparisonRate?: number;
  establishmentFee?: number;
  consolidateDebtIds?: string[];
}

export const PPSR_FEE = 3.4;

export function buildStructure(input: StructureInput): LoanStructure {
  const p = PANEL_PRODUCTS.find((x) => x.id === input.productId)!;
  const consolidated = p.allowsConsolidation ? MEMBER_DEBTS.filter((d) => input.consolidateDebtIds?.includes(d.id)) : [];
  const establishmentFee = input.establishmentFee ?? p.establishmentFee;
  const ppsrFee = p.security === "secured" ? PPSR_FEE : 0;
  const amountFinanced = input.vehiclePrice - input.deposit + establishmentFee + ppsrFee + consolidated.reduce((s, d) => s + d.balance, 0);
  const rate = input.rate ?? p.rate;
  return {
    productId: p.id,
    lender: p.lender,
    product: p.product,
    mark: p.mark,
    colour: p.colour,
    security: p.security,
    vehiclePrice: input.vehiclePrice,
    deposit: input.deposit,
    establishmentFee,
    ppsrFee,
    consolidated,
    amountFinanced,
    rate,
    comparisonRate: input.comparisonRate ?? p.comparisonRate,
    termMonths: input.termMonths,
    balloon: 0,
    monthlyAccountFee: p.monthlyFee,
    monthlyRepayment: calcPMT(amountFinanced, rate, input.termMonths),
  };
}

/** Months and total paid to clear a debt at its current repayment. */
export function debtPayoff(d: Debt) {
  let bal = d.balance;
  let months = 0;
  let paid = 0;
  const m = d.rate / 100 / 12;
  while (bal > 0.005 && months < 600) {
    const interest = bal * m;
    const pay = Math.min(d.monthlyRepayment, bal + interest);
    bal = bal + interest - pay;
    paid += pay;
    months += 1;
  }
  return { months, paid: Math.round(paid), interest: Math.round(paid - d.balance) };
}

/**
 * Like-for-like position across the same set of debts: the loan itself plus every
 * member debt that this structure does NOT pay off.
 */
export function position(s: LoanStructure, debts: Debt[] = MEMBER_DEBTS) {
  const remaining = debts.filter((d) => !s.consolidated.some((c) => c.id === d.id));
  const loanMonthly = s.monthlyRepayment + s.monthlyAccountFee;
  const loanTotal = loanMonthly * s.termMonths;
  const otherMonthly = remaining.reduce((sum, d) => sum + d.monthlyRepayment, 0);
  const otherTotal = remaining.reduce((sum, d) => sum + debtPayoff(d).paid, 0);
  return {
    loanMonthly,
    loanTotal,
    totalInterestAndFees: loanTotal - (s.amountFinanced - s.establishmentFee - s.ppsrFee),
    monthlyOutgoings: loanMonthly + otherMonthly,
    totalCost: loanTotal + otherTotal,
    remaining,
  };
}

export function compareStructures(current: LoanStructure, proposed: LoanStructure) {
  const a = position(current);
  const b = position(proposed);
  return {
    current: a,
    proposed: b,
    monthlyChange: b.monthlyOutgoings - a.monthlyOutgoings,
    totalCostChange: b.totalCost - a.totalCost,
    termChange: proposed.termMonths - current.termMonths,
    lenderChanged: current.productId !== proposed.productId,
    securityChanged: current.security !== proposed.security,
    consolidates: proposed.consolidated.length > 0,
    identical:
      current.productId === proposed.productId &&
      current.rate === proposed.rate &&
      current.termMonths === proposed.termMonths &&
      current.establishmentFee === proposed.establishmentFee &&
      current.consolidated.length === proposed.consolidated.length,
  };
}
