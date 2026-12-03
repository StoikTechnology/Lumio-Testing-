/**
 * REPAYMENT ESTIMATE DISCLOSURES (Australia)
 * ─────────────────────────────────────────────────────────────────────────────
 * Drafted against: National Consumer Credit Protection Act 2009 (Cth) and the
 * National Credit Code (Sch 1) incl. comparison-rate requirements; ASIC RG 209
 * (responsible lending) and RG 234 (advertising financial products); design &
 * distribution obligations (Corporations Act Pt 7.8A); ASIC Act consumer
 * protections (misleading or deceptive conduct). Business-purpose credit is
 * generally outside the National Credit Code.
 *
 * ⚠ HAVE YOUR COMPLIANCE ADVISER / LAWYER APPROVE THIS TEXT BEFORE GO-LIVE.
 * Licensee details come from env: VITE_LICENSEE_NAME, VITE_ACL_NUMBER,
 * VITE_LICENSEE_ABN, VITE_CREDIT_GUIDE_URL, VITE_PRIVACY_URL.
 */
import type { NumLike } from '../types/journey';

const env = import.meta.env ?? {};
const configured = !!(env.VITE_LICENSEE_NAME && env.VITE_LICENSEE_ABN && env.VITE_ACL_NUMBER);

/**
 * Clearly marked sample values for development and demo builds only. A production or customer build
 * can't be made without the real values (vite.config.ts licenseeGuard), so customers never see
 * these, and never see a "[Licensee name]" style placeholder.
 */
const SAMPLE = {
  name: 'Sample Licensee Pty Ltd (sample details)',
  abn: '51 824 753 556 (sample)',
  acl: '123456 (sample)',
};

export const LICENSEE = {
  name: (configured && env.VITE_LICENSEE_NAME) || SAMPLE.name,
  acl: (configured && env.VITE_ACL_NUMBER) || SAMPLE.acl,
  abn: (configured && env.VITE_LICENSEE_ABN) || SAMPLE.abn,
  creditGuideUrl: env.VITE_CREDIT_GUIDE_URL || '',
  privacyUrl: env.VITE_PRIVACY_URL || '',
  configured,
  /** True when the sample values above are showing (development and demo builds). */
  sample: !configured,
};

/** Prescribed comparison-rate warning (National Credit Code). Keep verbatim. */
export const COMPARISON_RATE_WARNING =
  'WARNING: This comparison rate is true only for the examples given and may not include all fees and charges. Different terms, fees or other loan amounts might result in a different comparison rate.';

/** The estimate a disclosure is built for (components/legal/useRepaymentEstimate.ts). */
export interface RepaymentEstimateInput {
  business: boolean;
  secured?: boolean;
  amount: NumLike;
  termMonths: NumLike;
  frequency?: string;
  frequencyLabel?: string | null;
  rate: NumLike;
  comp?: NumLike;
  compBench?: { amount?: number; months?: number } | null;
  lender?: string | null;
  predicted: boolean;
  brokerage?: NumLike;
  estFee?: NumLike;
  monthlyFee?: NumLike;
  balloon?: NumLike;
  repayment: NumLike;
}

export interface DisclosureSection {
  title: string;
  body: string;
  emphasis?: boolean;
}

const pct = (n: NumLike): string => `${Number(n).toFixed(2)}% p.a.`;
const money = (n: NumLike): string => '$' + Math.round(Number(n || 0)).toLocaleString('en-AU');
/** "a", "a and b", "a, b and c" */
const listOf = (items: string[]): string => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/**
 * Builds the disclosure for the estimate on screen.
 * est = { business, secured, amount, termMonths, rate, comp, compBench, lender, predicted, brokerage, estFee, monthlyFee, balloon, frequencyLabel, repayment }
 */
export function repaymentDisclosure(est: RepaymentEstimateInput): { anika: string; sections: DisclosureSection[] } {
  const terms = `${money(est.amount)} over ${est.termMonths ? `${est.termMonths} months` : 'the term you choose'}`;
  const rateNote = est.predicted
    ? `This is Anika's estimate of the rate ${est.lender} is likely to offer. It's based on the information entered so far and ${est.lender}'s published rate range.`
    : "This is a sample rate we use until Anika has enough information to estimate a lender's rate.";
  const feeParts = [
    est.brokerage ? `our brokerage fee of ${money(est.brokerage)} (added to the loan)` : null,
    est.estFee ? `the lender's establishment fee of ${money(est.estFee)}` : null,
    est.monthlyFee ? `the lender's account fee of ${money(est.monthlyFee)} a month` : null,
  ].filter((x): x is string => !!x);
  const freq = est.frequencyLabel ? `${est.frequencyLabel.toLowerCase()} ` : '';

  const anika = est.business
    ? `This repayment is my estimate, not an offer. I've used ${est.predicted ? `the rate I expect ${est.lender} to offer` : 'a sample rate'} on ${terms}${est.balloon ? `, with a balloon payment of ${money(est.balloon)} due at the end` : ''}. Business loans aren't covered by consumer credit laws, so lenders don't have to show a comparison rate. You'll also sign a declaration that the loan is mainly for business. The lender will confirm your actual rate and repayments once you've completed your application and they've assessed it.`
    : `This repayment is my estimate, not an offer. I've used ${est.predicted ? `the rate I expect ${est.lender} to offer you` : 'a sample rate'} on ${terms}${feeParts.length ? `, including ${listOf(feeParts)}` : ''}. The comparison rate combines the interest rate and known fees into one yearly rate, so you can compare loans more easily. It uses the standard example the law requires: $30,000 over 5 years. Your actual rate, fees and repayments will be in the lender's contract. You'll get the contract once you've completed your application and the lender has assessed it. Checking doesn't affect your credit score.`;

  const sections: DisclosureSection[] = [
    {
      title: 'This is an estimate, not an offer or approval',
      body: `The ${freq}repayment of ${money(est.repayment)} is an estimate on ${terms} at ${pct(est.rate)}. ${rateNote} It assumes the rate stays the same for the whole term. It also assumes every repayment is made on time and in full, with no extra or early repayments. Amounts are rounded. ${feeParts.length ? `It includes ${listOf(feeParts)}. ` : ''}It doesn't include fees we don't know yet. Examples are unpublished lender establishment or account fees, Personal Property Securities Register (PPSR) registration, late payment or early termination fees, insurance or government charges.${est.balloon ? ` A balloon (residual) payment of ${money(est.balloon)} is due at the end of the term, on top of the regular repayments.` : ''}`,
    },
    ...(!est.business && est.comp ? [{
      title: 'Comparison rate',
      body: `The comparison rate is ${pct(est.comp)}. It's calculated on a ${est.secured ? 'secured' : 'unsecured'} fixed rate loan of ${money(est.compBench?.amount ?? 30000)} over ${(est.compBench?.months ?? 60) / 12} years at ${pct(est.rate)}, including known upfront and ongoing fees. ${COMPARISON_RATE_WARNING}`,
      emphasis: true,
    }] : []),
    {
      title: 'Subject to credit assessment',
      body: est.business
        ? "Any loan is subject to the lender's credit assessment, its lending criteria and acceptable security. The lender will also verify the business and its directors. Directors may be asked to give personal guarantees. We recommend getting independent legal advice before signing a guarantee."
        : "Any loan is subject to the lender's credit assessment and lending criteria. The lender will also verify your identity, income, expenses and liabilities. Under the National Consumer Credit Protection Act 2009, we and the lender must make reasonable inquiries about your requirements, objectives and financial situation. We must also verify your financial situation. We and the lender can only proceed if the loan is not unsuitable for you.",
    },
    {
      title: 'How we estimate rates and approval likelihood',
      body: "Anika estimates rates, repayments and approval likelihood from the information you've entered and lenders' published policies and rate ranges. Lenders set the final rate based on their own assessment. It may be higher or lower than the estimate. Approval likelihood is a guide only. It isn't a prediction or a guarantee that a lender will approve you.",
    },
    {
      title: 'Fees and commissions',
      body: `${LICENSEE.name} may charge a brokerage fee for credit assistance, as shown above. ${LICENSEE.name} may also receive a commission from the lender. Full details are in our Credit Guide${est.business ? '' : ', and in the Credit Quote and Credit Proposal Disclosure we give you before you apply'}.`,
    },
    {
      title: 'General information only',
      body: `This is general information only. It doesn't take into account your objectives, financial situation or needs. Before you decide, consider whether the product is right for you. Read the lender's contract terms${est.business ? '' : ', the key fact sheet (where provided) and the Target Market Determination'}.${est.business ? ' Talk to your accountant about how GST and tax apply.' : ''}`,
    },
    {
      title: 'Credit checks and privacy',
      body: "Getting an estimate doesn't involve a credit enquiry and doesn't affect your credit score. A credit check is only made with your consent, when you choose a lender and apply. We handle your information under the Privacy Act 1988 and our Privacy Policy.",
    },
    ...(est.business ? [{
      title: 'Credit for business purposes',
      body: "Credit provided wholly or predominantly for business purposes is generally not regulated by the National Credit Code. This means consumer credit protections may not apply, such as responsible lending obligations and comparison rate requirements. You'll be asked to sign a declaration that the loan is for business purposes. Only sign it if the loan is mainly for business use.",
    }] : []),
    {
      title: 'Hardship and complaints',
      body: "If you have trouble making repayments, contact your lender as early as possible. Lenders have processes to help people in financial hardship. If you have a complaint, contact us first. If it isn't resolved, you can contact the Australian Financial Complaints Authority (AFCA) at www.afca.org.au or on 1800 931 678.",
    },
    {
      title: 'Who provides this service',
      body: `Credit assistance is provided by ${LICENSEE.name} (ABN ${LICENSEE.abn}), Australian Credit Licence ${LICENSEE.acl}.`,
    },
  ];
  return { anika, sections };
}
