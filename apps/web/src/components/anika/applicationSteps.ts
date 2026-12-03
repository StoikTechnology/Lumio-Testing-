/**
 * The steps of an application for Anika's guide (ApplicationGuide), marked done / current / upcoming
 * from real state: journey progress, the API's sync status (submitted) and verification (account,
 * documents, bank). No timing is promised: "usually" only.
 */

export type GuideStepState = 'done' | 'current' | 'upcoming';

export interface GuideStep {
  id: string;
  title: string;
  /** What happens in this step (plain words, honest timing: "usually", never a promise). */
  what: string;
  /** Live detail from the application ("2 of 3 uploaded"). */
  detail?: string | null;
  state: GuideStepState;
  optional?: boolean;
}

/** The facts each step is marked from (journey progress, the API's sync status and verification). */
export interface GuideFacts {
  /** The customer has reached Your matches (everything before it is answered). */
  toldUs: boolean;
  /** Sent to our credit team (a lender chosen and submitted). */
  submitted: boolean;
  lender: string | null;
  account: boolean;
  docsDone: boolean;
  docsTotal: number;
  docsUploaded: number;
  bankDone: boolean;
}

/** The steps of an application, from real state: done, the current one, and what's still to come. */
export function guideSteps(f: GuideFacts): GuideStep[] {
  const raw: Omit<GuideStep, 'state'>[] = [
    { id: 'about', title: 'Tell us about you', what: 'Your loan, your details and your finances. You can come back and change any answer.' },
    { id: 'matches', title: 'Your matches', what: 'I compare your answers with our lenders and show up to 3 loans that may suit you. You choose one.',
      detail: f.lender ? `You chose ${f.lender}` : null },
    { id: 'account', title: 'Create account', what: 'Verify your email and mobile so we can keep you updated.' },
    { id: 'documents', title: 'Documents', what: 'Upload your ID and payslips. I check each one as it arrives.',
      detail: f.docsTotal ? `${f.docsUploaded} of ${f.docsTotal} uploaded` : null },
    { id: 'bank', title: 'Bank statements', what: 'Connect your bank or upload statements. Lenders usually ask for them.', optional: true },
    { id: 'review', title: 'Our credit team reviews', what: 'A Lumio Finance broker checks everything before it goes to the lender. This usually takes a few business days once we have what we need.' },
    { id: 'lender', title: 'Lender assessment', what: "The lender runs its own checks, including a full credit check, and decides. How long this takes depends on the lender." },
    { id: 'settle', title: 'Approval and settlement', what: 'If the lender approves, you sign the loan documents and the lender pays out the loan. We guide you through it.' },
  ];
  const done: Record<string, boolean> = {
    about: f.toldUs || f.submitted,
    matches: f.submitted,
    account: f.account,
    documents: f.docsDone && f.submitted,
    bank: f.bankDone,
    review: false,
    lender: false,
    settle: false,
  };
  // The current step: the first required one not done yet (an optional step is never "current" on its own).
  const current = raw.find(s => !done[s.id] && !s.optional)?.id;
  return raw.map(s => ({ ...s, state: done[s.id] ? 'done' : s.id === current ? 'current' : 'upcoming' }));
}
