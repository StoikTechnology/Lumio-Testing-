export type LoanStatus = "Approved" | "Active" | "Settled" | "Declined";

export interface Loan {
  id: string;
  type: string;
  name?: string;
  desc?: string;

  lender: string;
  amount: number;
  term: number;
  rate: number;

  status?: LoanStatus;

  icon?: string;
  ic?: string;
  bg?: string;

  startDate?: string;
  endDate?: string;
  lenderPhone?: string;
  bank?: string;
  bsb?: string;
  acc?: string;
  debitDay?: number;
  paidCount?: number;
  applicationDate?: string;
  approvalDate?: string;
  settlementDate?: string;
  dealership?: string;
  dealershipAddress?: string;
  analyst?: string;
  analystRole?: string;
  analystEmail?: string;
  monthlyIncome?: number;
  monthlyExpenses?: number;
  monthlyCommitments?: number;
  monthlySurplus?: number;
  contractStatus?: "Signed" | "Not available";
}
