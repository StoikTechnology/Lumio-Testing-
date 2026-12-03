import { calcPMT } from "@/shared/lib/finance";

export const fmtW = (n: number) => "$" + Math.round(n).toLocaleString() + "/wk";
export const fmtN = (n: number) => Math.round(n).toLocaleString();
export const toWeekly = (m: number) => Math.round((m * 12) / 52);

export const calcWeekly = (
  price: number,
  deposit: number,
  rate: number,
  term: number,
  balloon: number,
) => {
  const loan = price - deposit;
  const bal = Math.round((loan * balloon) / 100);
  const pv = loan - bal / Math.pow(1 + rate / 100 / 12, term);
  return toWeekly(calcPMT(pv, rate, term));
};
