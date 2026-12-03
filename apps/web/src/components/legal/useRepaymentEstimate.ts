import { useApp } from '../../context/AppContext';
import type { RepaymentFrequencyId } from '../../utils/format';
import type { RepaymentEstimateInput } from '../../data/legalDisclosures';
import type { NumLike } from '../../types/journey';

/** The estimate shown on screen (also the input to repaymentDisclosure). */
export interface RepaymentEstimateData extends RepaymentEstimateInput {
  secured: boolean;
  amount: NumLike;
  termMonths: NumLike;
  frequency: RepaymentFrequencyId;
  frequencyLabel: string;
  rate: number;
  comp: number | undefined;
  compBench: { amount: number; months: number };
  lender: string | null;
  repayment: number;
  /** The same repayment a week and a month (from the API). */
  weekly: number;
  monthly: number;
  /** "5 years (60 months)" */
  termLabel: string | null;
  /** How the rate compares with today's lowest rate on our panel (predicted estimates only). */
  lowestNote: string | null;
  aboveLowest: number | null;
}

const LABEL = { weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly' } as const;

/**
 * The repayment and comparison rate shown with the legal disclosure — computed by the API
 * (Anika's top predicted lender, else an illustrative rate; services/api/app/services/
 * customer_view.py). Null until the first estimate arrives.
 */
export function useRepaymentEstimate(frequency: RepaymentFrequencyId = 'weekly'): RepaymentEstimateData | null {
  const { assessment } = useApp();
  const r = assessment?.repayment;
  if (!r) return null;
  return {
    business: r.business, secured: r.secured, amount: r.amount, termMonths: r.termMonths, frequency, frequencyLabel: LABEL[frequency],
    rate: r.rate, comp: r.comp ?? undefined, compBench: { amount: r.compBench.amount, months: r.compBench.months },
    lender: r.lender, predicted: r.predicted,
    brokerage: r.brokerage, estFee: r.estFee, monthlyFee: r.monthlyFee, balloon: r.balloon,
    repayment: r.repayments[frequency],
    weekly: r.repayments.weekly, monthly: r.repayments.monthly,
    termLabel: r.termLabel, lowestNote: r.lowestNote, aboveLowest: r.aboveLowest,
  };
}
