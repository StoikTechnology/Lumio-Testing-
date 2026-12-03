export interface Opportunity {
  type: string;
  subtitle: string;
  lender: string;
  oldRate?: string;
  newRate: string;
  oldRepay: string;
  newRepay: string;
  saving: string;
  annualSaving: string;
  warning?: string;
  prob?: number;
}
