/**
 * Anika's explanation of a revised offer.
 *
 * Every number comes from loanStructure.ts; this file only turns them into plain English.
 * In production the same structured output is what the LLM is allowed to phrase, so Anika
 * can never state a figure the engine didn't calculate (see blueprint section 10).
 */
import { calcPMT } from "@/shared/lib/finance";
import { compareStructures, debtPayoff, type LoanStructure } from "./loanStructure";
import { APPLICANTS } from "./applicationData";
import type { Proposal } from "./proposals";

const money = (n: number) => n.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });

/** Months and total paid if the member keeps paying `payment` per month on the proposed loan. */
function payoffAt(s: LoanStructure, payment: number) {
  const m = s.rate / 100 / 12;
  let bal = s.amountFinanced;
  let months = 0;
  let paid = 0;
  while (bal > 0.5 && months < 600) {
    const interest = bal * m;
    const pay = Math.min(payment, bal + interest);
    bal = bal + interest - pay;
    paid += pay + s.monthlyAccountFee;
    months += 1;
  }
  return { months, paid: Math.round(paid) };
}

export interface AnikaExplanation {
  summary: string;
  why: string[];
  pros: string[];
  cons: string[];
  keepCurrentIf: string[];
  questions: { q: string; a: string }[];
}

export function explainProposal(base: LoanStructure, p: Proposal): AnikaExplanation {
  const s = p.proposed;
  const c = compareStructures(base, s);
  const partner = APPLICANTS.find((a) => !a.isYou);
  const card = s.consolidated[0];
  const cardPayoff = card ? debtPayoff(card) : undefined;
  const keepPaying = payoffAt(s, c.current.monthlyOutgoings - s.monthlyAccountFee);
  const keepPayingSaves = c.current.totalCost - keepPaying.paid;
  const rateGap = s.rate - base.rate;

  const summary = c.consolidates
    ? `${p.createdBy.name.split(" ")[0]} is suggesting one ${s.security} loan with ${s.lender} that pays for the car and clears your ${card?.label}. Your monthly debt repayments drop by ${money(-c.monthlyChange)}, but over the full term it costs ${money(Math.abs(c.totalCostChange))} ${c.totalCostChange > 0 ? "more" : "less"} than keeping things as they are.`
    : `${p.createdBy.name.split(" ")[0]} found the same kind of loan with ${s.lender} at ${s.rate.toFixed(2)}% instead of ${base.rate.toFixed(2)}%. You'd pay ${money(-c.monthlyChange)} less each month and ${money(-c.totalCostChange)} less overall.`;

  const why = p.rationale.reasons;

  const pros: string[] = [];
  if (c.monthlyChange < 0) pros.push(`${money(-c.monthlyChange)} less going out each month on debt (${money(c.proposed.monthlyOutgoings)} instead of ${money(c.current.monthlyOutgoings)}).`);
  if (c.totalCostChange < 0) pros.push(`${money(-c.totalCostChange)} less in total over the life of the loan.`);
  if (card && cardPayoff) pros.push(`Your ${card.label} at ${card.rate}% is paid off on day one. At ${money(card.monthlyRepayment)} a month it would otherwise take ${cardPayoff.months} months and ${money(cardPayoff.interest)} in interest to clear.`);
  if (c.consolidates) pros.push("One repayment, one due date and a fixed end date, instead of a car loan plus a revolving card balance.");
  if (s.security === "unsecured" && base.security === "secured") pros.push("The car isn't security for the loan: no PPSR registration, and you can sell or trade it without paying the lender out first.");
  if (c.lenderChanged && !c.consolidates && rateGap < 0) pros.push(`Lower rate (${s.rate.toFixed(2)}% vs ${base.rate.toFixed(2)}%) with the same structure and term.`);
  if (s.establishmentFee < base.establishmentFee) pros.push(`Establishment fee is ${money(base.establishmentFee - s.establishmentFee)} lower.`);

  const cons: string[] = [];
  if (c.totalCostChange > 0) cons.push(`Costs ${money(c.totalCostChange)} more in total than your current loan plus the card, mainly because the card balance is now repaid over ${s.termMonths} months instead of about ${cardPayoff?.months ?? s.termMonths} months.`);
  if (rateGap > 0) cons.push(`Higher rate on the car portion: ${s.rate.toFixed(2)}% unsecured vs ${base.rate.toFixed(2)}% secured.`);
  if (c.termChange > 0) cons.push(`Takes ${c.termChange} months longer to pay off.`);
  if (card) cons.push(`The ${card.label} must be closed at settlement, so you lose that credit limit and any card rewards.`);
  if (c.lenderChanged) cons.push(`${s.lender} will make a new credit enquiry on ${partner ? "both your files" : "your file"}, and your application starts their assessment fresh.`);
  if (s.establishmentFee > base.establishmentFee) cons.push(`Establishment fee is ${money(s.establishmentFee - base.establishmentFee)} higher.`);
  const watch = p.rationale.lenderFit.filter((f) => f.fit === "watch");
  watch.forEach((f) => cons.push(`${f.criterion}: ${f.note}`));

  const keepCurrentIf: string[] = [];
  if (c.totalCostChange > 0) keepCurrentIf.push("Paying the least in total matters more to you than lower monthly repayments.");
  if (card) keepCurrentIf.push(`You could pay the ${card.label} off faster than ${money(card.monthlyRepayment)} a month. That makes your current setup cheaper still.`);
  if (card) keepCurrentIf.push("You want to keep the card open for travel, emergencies or rewards.");
  if (s.security === "unsecured") keepCurrentIf.push("You'd rather have the lowest possible rate on the car itself.");

  const questions: { q: string; a: string }[] = [];
  if (c.consolidates && keepPaying.months < s.termMonths) {
    questions.push({
      q: "What if I keep paying what I pay now?",
      a: `If you keep paying ${money(c.current.monthlyOutgoings)} a month, the same as your car loan and card today, the new loan would be cleared in about ${keepPaying.months} months instead of ${s.termMonths}. You'd repay about ${money(keepPaying.paid)} in total, ${keepPayingSaves > 0 ? `${money(keepPayingSaves)} less than your current setup` : `${money(-keepPayingSaves)} more than your current setup`}. Check the loan contract for any early repayment fee before you rely on this.`,
    });
  }
  if (s.security === "unsecured")
    questions.push({
      q: "What happens to my car?",
      a: "You own it outright from settlement. Because the lender doesn't hold the car as security, there's no PPSR registration against it and you can sell it whenever you like. The loan itself still has to be repaid on schedule either way.",
    });
  if (card)
    questions.push({
      q: "Why not just pay the card off separately?",
      a: `You can, and it's cheaper overall: ${money(c.current.totalCost)} vs ${money(c.proposed.totalCost)}. The catch is cash flow: ${money(c.current.monthlyOutgoings)} a month instead of ${money(c.proposed.monthlyOutgoings)} until the card is gone, about ${cardPayoff?.months} months. ${p.createdBy.name.split(" ")[0]} weighed that against your monthly buffer.`,
    });
  questions.push({
    q: "Will this affect my credit score?",
    a: `${c.lenderChanged ? `${s.lender} will make a credit enquiry, which shows on your credit file. ` : ""}${card ? `Closing the card also removes a ${money(card.balance)} limit that lenders count as a commitment when they work out what you can afford. ` : ""}Your scores today are strong (${p.rationale.profile.find((f) => f.label.startsWith("Credit"))?.value ?? "on file"}), and one enquiry has a small, temporary effect.`,
  });
  if (partner)
    questions.push({
      q: `What does ${partner.firstName} need to do?`,
      a: `${partner.firstName} needs to accept this offer in ${partner.firstName}'s own dashboard too, and finish the remaining steps of their application. Nothing goes to ${s.lender} until you've both accepted. Until then you can switch back to your original application.`,
    });
  questions.push({
    q: "What's the difference between the rate and the comparison rate?",
    a: `The interest rate (${s.rate.toFixed(2)}%) is what's charged on the balance. The comparison rate (${s.comparisonRate.toFixed(2)}%) also folds in the standard fees, so it's the fairer way to compare lenders. It's calculated on a standard example loan, so your own cost depends on your amount and term.`,
  });

  return { summary, why, pros, cons, keepCurrentIf, questions };
}

/** Breakdown used by the Fine print tab. */
export function repaymentFacts(s: LoanStructure) {
  const interest = s.monthlyRepayment * s.termMonths - s.amountFinanced;
  return {
    monthly: s.monthlyRepayment,
    totalInterest: Math.round(interest),
    totalFees: Math.round(s.establishmentFee + s.ppsrFee + s.monthlyAccountFee * s.termMonths),
    check: calcPMT(s.amountFinanced, s.rate, s.termMonths),
  };
}
