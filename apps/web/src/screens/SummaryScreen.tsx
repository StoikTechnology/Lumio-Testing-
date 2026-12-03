import { useCallback, useMemo } from "react";
import { ShieldCheck, ClipboardList, Pencil } from "lucide-react";
import { useApp } from "../context/AppContext";
import { SCREENS, getStep } from "../constants/screens";
import { missingFor } from "../validations/screenRequirements";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { BtnPrimary, BtnGhost, BtnRow } from "../components/common/Button";
import { SnapCard } from "../components/ui/SnapCard";
import { SvcPill } from "../components/common/Badge";
import { SNAP_CARDS } from "../data/summaryData";
import { EMPLOYMENT_LABEL as EMP_LABEL } from "../data/assessmentReference";
import { BUSINESS_STRUCTURES, bandLabel } from "../data/industries";
import anikaLogo from "../assets/anika.png";
import { AnikaNoMatch } from "../components/anika/AnikaNoMatch";
import { repaymentPair } from "../utils/format";

import type { CustomerAssessment, CustomerBusiness } from "../integrations/lumio/types";
import type { EstimateState } from "../types/app";

type BusinessAssessment = CustomerBusiness;

import "./SummaryScreen.css";

/** One summary row: [label, value, tone?]. */
type SnapField = (string | undefined)[];

interface SnapCardData {
  id: string;
  icon: string;
  title: string;
  screenId?: string;
  sub: string;
  fields: SnapField[];
}

/** What the Anika hero card shows (consumer DSR view or commercial DSCR view). */
interface Serviceability {
  business?: boolean;
  pill: string;
  pillCls: string;
  narrative: string;
  dtiLabel?: string;
  dtiVal: string;
  dtiFill: string;
  dtiNote: string;
  surplus: string;
  surplusOk: boolean;
  surplusLabel?: string;
  matches: string;
  incomeLabel?: string;
  incomeAnnual: string;
  incomeSub: string;
  incomeOk?: boolean;
  netAssetsOverride?: number;
  netLabel?: string;
}

const RESIDENCY_SHORT: Record<string, string | undefined> = { citizen: 'Citizen', pr: 'Permanent resident', visa: 'Visa holder' };
const RESIDENCY_LONG: Record<string, string | undefined> = { citizen: 'Australian citizen', pr: 'Permanent resident', visa: 'Visa holder' };
const VERIFICATION_LABEL: Record<string, string | undefined> = { unverified: 'Waiting for payslips', verified: 'Matches your payslips', variance: 'Checked, with small differences', mismatch: "Doesn't match your payslips" };
const HEADLINE_PILL_CLS: Record<string, string | undefined> = { green: 'green', amber: 'yellow', grey: 'yellow' };
const HEADLINE_PILL: Record<string, string | undefined> = { green: 'Looks affordable', amber: 'Affordable with conditions', grey: 'Income needed' };
/** Shown where a value hasn't been entered yet. */
const NOT_PROVIDED = 'Not provided';

/** "3 years 2 months", "1 year", "5 months" from a number of months. */
function duration(m: number | null | undefined) {
  if (m === null || m === undefined) return 'Not known';
  const y = Math.floor(m / 12), mo = m % 12;
  const parts = [y ? `${y} year${y === 1 ? '' : 's'}` : '', mo || !y ? `${mo} month${mo === 1 ? '' : 's'}` : ''];
  return parts.filter(Boolean).join(' ');
}

/** Loan term in words: whole years where it divides evenly, otherwise months. */
function termText(months: number | null | undefined) {
  if (!months) return 'term not set';
  return months % 12 === 0 ? `${months / 12} year${months === 12 ? '' : 's'}` : `${months} months`;
}

/** The term as its own item: "5 years (60 months)" (same wording as the API's termLabel). */
function termLabel(months: number) {
  return months % 12 === 0 ? `${termText(months)} (${months} months)` : `${months} months`;
}

function parseCurrency(str: unknown) {
  return parseFloat(String(str ?? "").replace(/[^0-9.]/g, "")) || 0;
}

function formatAUD(n: number | null | undefined) {
  if (n === null || n === undefined) return NOT_PROVIDED;
  return (
    (n < 0 ? "−$" : "$") +
    Math.abs(n).toLocaleString("en-AU", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

/** The steps each summary section covers (its "answers needed" badge, PF-11). */
const SNAP_SCREENS: Record<string, string[] | undefined> = {
  loan: ['loandetails'], profile: ['profile'], income: ['income'], assets: ['assets', 'liabilities'], expenses: ['expenses'],
  business: ['business'], directors: ['directors'],
};

const STATUS_LABEL: Record<string, string | undefined> = { not_started: 'Not started', not_sent: 'Not invited', invited: 'Link sent', opened: 'Opened', in_progress: 'In progress', completed: 'Completed' };

/** Commercial snap cards: loan, business, directors (status only), financials, A&L. */
function businessSnapCards(a: CustomerAssessment, business: BusinessAssessment): SnapCardData[] {
  const loan = a.profile.loan, b = business.profile, svc = business.svc, f = b.financials;
  const best = a.cards?.[0];
  const yrs = duration;
  const structure = BUSINESS_STRUCTURES.find(x => x.id === b.structure)?.title ?? b.structure;
  return [
    {
      id: 'loan', icon: 'Briefcase', title: 'Product and loan', screenId: 'product',
      sub: `${loan.productLabel} · ${formatAUD(loan.amount)} · ${termText(loan.termMonths)}`,
      fields: [
        ['Product', loan.productLabel ?? 'Not chosen'], ['Loan amount', formatAUD(loan.amount)],
        ['Term', loan.termMonths ? termLabel(loan.termMonths) : 'Not set', loan.termMonths ? undefined : 'yellow'],
        ['Purpose', loan.purposeLabel ?? NOT_PROVIDED],
        ...(loan.equipmentClass ? [['Equipment type', loan.equipmentClass]] : []),
        ...(loan.isAsset ? [['GST on the purchase', loan.gstOnPurchase ? 'Yes, you can claim it' : 'No']] : []),
        ['Estimated repayments', best ? repaymentPair(best.weekly, best.monthly) : 'Not available yet'],
        ['Estimated interest rate', best ? `${best.rateNum}% p.a.` : a.noPolicy ? 'Lender will quote' : 'Not available yet'],
        ...(best?.lowestNote ? [["Compared with today's lowest rate", best.lowestNote]] : []),
      ],
    },
    {
      id: 'business', icon: 'Building2', title: 'Business', screenId: 'business',
      sub: [b.entityName || 'Not entered', structure, b.lookedUp ? 'ABN checked' : 'ABN still to be checked'].filter(Boolean).join(' · '),
      fields: [
        ['Legal name', b.entityName || NOT_PROVIDED, b.lookedUp ? 'green' : 'yellow'], ['ABN', b.abn || NOT_PROVIDED],
        ['ABN status', b.lookedUp ? b.abnStatus || 'Not known' : 'Still to be checked', b.lookedUp && b.abnStatus === 'Active' ? 'green' : 'yellow'],
        ['Time trading', b.lookedUp ? yrs(b.abnMonths) : 'Still to be checked', b.lookedUp && (b.abnMonths ?? 0) >= 24 ? 'green' : 'yellow'],
        ['Registered for GST', b.lookedUp ? (b.gstRegistered ? yrs(b.gstMonths) : 'Not registered') : 'Still to be checked', b.lookedUp && b.gstRegistered ? undefined : 'yellow'],
        ['Industry', b.industry || NOT_PROVIDED], ['Size', [b.employees, b.turnoverBand].filter((x): x is string => !!x).map(bandLabel).join(' · ') || NOT_PROVIDED],
      ],
    },
    {
      id: 'directors', icon: 'Users', title: 'Directors and guarantors', screenId: 'directors',
      sub: `${b.profilesComplete ?? 0} of ${b.profilesRequired ?? 0} private profiles finished`,
      fields: b.directors.length ? b.directors.map(d => [`${d.name || 'Name not added'}${d.guarantor ? ' (guarantor)' : ''}`, STATUS_LABEL[String(d.status)] ?? String(d.status), d.status === 'completed' ? 'green' : 'yellow']) : [['Directors', 'None added', 'yellow']],
    },
    {
      id: 'financials', icon: 'BarChart3', title: 'Business financials', screenId: 'financials',
      sub: f.provided ? `Turnover ${formatAUD(f.turnover)} · yearly earnings ${formatAUD(f.ebitda)}` : svc.mode === 'lowdoc' ? 'Full financial statements may not be needed' : NOT_PROVIDED,
      fields: f.provided ? [
        ['Turnover', formatAUD(f.turnover)], ['Net profit', formatAUD(f.netProfit)], ['Yearly earnings', formatAUD(f.ebitda)],
        ['Repayment cover', svc.dscr ? `${svc.dscr.toFixed(2)}×` : 'Not known yet', svc.dscrOk ? 'green' : 'yellow'],
        ['BAS', f.basLodged === true ? 'All lodged' : f.basLodged === false ? 'Some outstanding' : NOT_PROVIDED, f.basLodged === false ? 'yellow' : undefined],
        ['Tax owed to the ATO', f.atoDebt ? `${formatAUD(f.atoDebt)}${f.atoPlan ? ' · on a payment plan' : ''}` : 'None', f.atoDebt && !f.atoPlan ? 'yellow' : undefined],
      ] : [['Financial statements', svc.mode === 'lowdoc' ? 'May not be needed' : 'Needed', svc.mode === 'lowdoc' ? 'green' : 'yellow']],
    },
    {
      id: 'assets', icon: 'Scale', title: 'Business assets and debts', screenId: 'businessal',
      sub: `${formatAUD(b.assetsTotal)} in assets · ${formatAUD(b.liabTotal)} in debts`,
      fields: [
        ['Total assets', formatAUD(b.assetsTotal)], ['Total debts', formatAUD(b.liabTotal)],
        ['Net position', formatAUD(b.netPosition), (b.netPosition ?? 0) >= 0 ? 'green' : 'yellow'],
        ['Business repayments', `${formatAUD(b.existingMonthly)} a month`],
        ...(b.refinanceBalance ? [['To be paid out by the new loan', formatAUD(b.refinanceBalance), 'yellow']] : []),
      ],
    },
  ];
}

function buildBusinessServiceability(a: CustomerAssessment, business: BusinessAssessment): Serviceability {
  const svc = business.svc, b = business.profile;
  const ok = svc.mode === 'dscr' ? svc.dscrOk : svc.mode === 'lowdoc';
  const cover = svc.dscr ? Math.min(100, (svc.dscr / 3) * 100) : 0;
  return {
    business: true,
    pill: svc.mode === 'pending' ? 'Financials needed' : svc.mode === 'lowdoc' ? 'Fewer documents needed' : ok ? 'Looks affordable' : 'Repayment cover is low',
    pillCls: svc.mode === 'pending' ? 'yellow' : ok ? 'green' : 'red',
    narrative: a.noPolicy
      ? `<strong>Lenders quote this product individually.</strong> ${a.recommendation.suggestion ?? ''}`
      : a.cards?.length
        ? `I've compared the business with what <strong>${a.counts.panel} business loans</strong> look for. I used its trading results, its ABN and GST history and ${b.guarantors} director guarantee${b.guarantors === 1 ? '' : 's'}. <strong>${a.counts.matches}</strong> ${a.counts.matches === 1 ? 'loan' : 'loans'} may suit the business.`
        : `<strong>${a.recommendation.headline}.</strong> ${a.recommendation.suggestion ?? ''}`,
    dtiLabel: 'Repayment cover',
    dtiVal: svc.dscr ? `${svc.dscr.toFixed(2)}×` : 'Not known yet',
    dtiFill: `${cover}%`,
    dtiNote: svc.mode === 'dscr'
      ? `<strong>The business earns ${formatAUD(svc.ebitda)} a year</strong> (${formatAUD(svc.netMonthly)} a month) before interest, tax and depreciation. That covers its loan repayments of <strong>${formatAUD(svc.totalOutgoings)} a month</strong> about <strong>${svc.dscr?.toFixed(2) ?? '0'} times</strong>. Those repayments are ${formatAUD(svc.commitmentsMonthly)} a month you pay now, plus this loan${svc.assessmentRate != null ? ` tested at ${svc.assessmentRate.toFixed(2)}%` : ''}.${svc.minDscr != null ? ` Most lenders look for at least ${svc.minDscr.toFixed(2)} times.` : ''}`
      : svc.mode === 'lowdoc' ? `Lenders will usually accept ${(svc.docPath.evidence ?? []).join(', ').toLowerCase()} instead of full financial statements.` : 'Enter your turnover and net profit to see how well the business covers its loan repayments.',
    surplus: svc.mode === 'dscr' ? formatAUD(svc.surplus) : 'Not known yet',
    surplusOk: svc.mode !== 'dscr' || (svc.surplus ?? 0) >= 0,
    surplusLabel: 'Left over each month',
    matches: a.noPolicy ? 'By quote' : `${a.counts.matches} of ${a.counts.panel}`,
    incomeLabel: 'Yearly earnings',
    incomeAnnual: svc.mode === 'dscr' ? formatAUD(svc.ebitda) : 'Not known yet',
    incomeSub: svc.mode === 'dscr' ? `Turnover ${formatAUD(svc.turnover)}` : svc.mode === 'lowdoc' ? 'Full financials may not be needed' : 'Financials needed',
    incomeOk: svc.mode !== 'pending',
    netAssetsOverride: b.netPosition ?? undefined,
    netLabel: 'Business net position',
  };
}

/** Rebuild the snap cards from what the customer actually entered (as the API normalised it). */
function liveSnapCards(cards: SnapCardData[], a: CustomerAssessment, netAssets: number): SnapCardData[] {
  const p = a.profile, inc = a.income, svc = a.serviceability;
  const best = a.cards?.[0];
  const yrs = duration;
  const debts = p.liabilities.reduce((t, l) => t + (l.balance ?? 0), 0);
  const assets = netAssets + debts;
  const hem = svc?.hem ?? null;
  const declared = p.expenses.declaredMonthly ?? 0;
  const live: Record<string, Pick<SnapCardData, 'sub' | 'fields'> | undefined> = {
    loan: {
      sub: `${p.loan.productLabel} · ${formatAUD(p.loan.amount)} · ${termText(p.loan.termMonths)}`,
      fields: [
        ['Product', p.loan.productLabel ?? 'Not chosen'],
        ['Loan amount', formatAUD(p.loan.amount)],
        ['Term', p.loan.termMonths ? termLabel(p.loan.termMonths) : 'Not set', p.loan.termMonths ? undefined : 'yellow'],
        ['Purpose', p.loan.purposeLabel ?? NOT_PROVIDED],
        ['Security', p.loan.secured ? 'Secured' : 'Unsecured'],
        ['Estimated repayments', best ? repaymentPair(best.weekly, best.monthly) : 'Not available yet'],
        ['Estimated interest rate', best ? `${best.rateNum}% p.a.` : 'Not available yet'],
        ['Estimated comparison rate', best ? `${best.compNum}% p.a.` : 'Not available yet'],
        ...(best?.lowestNote ? [["Compared with today's lowest rate", best.lowestNote]] : []),
        ['Joint applicant', p.applicant.jointApplicant ? 'Yes' : 'No'],
      ],
    },
    profile: {
      sub: [EMP_LABEL[String(p.employment.primaryType)], p.applicant.livingLabel, RESIDENCY_SHORT[String(p.applicant.residency)]].filter(Boolean).join(' · '),
      fields: [
        ['Name', p.applicant.name || NOT_PROVIDED, p.applicant.name ? undefined : 'yellow'],
        ['Employment', EMP_LABEL[String(p.employment.primaryType)] ?? NOT_PROVIDED],
        ['Employer', p.employment.employer ?? NOT_PROVIDED, p.employment.employer ? undefined : 'yellow'],
        ['Living situation', p.applicant.livingLabel ?? NOT_PROVIDED],
        ['Time at address', yrs(p.applicant.monthsAtAddress), (p.applicant.monthsAtAddress ?? 0) >= 12 ? 'green' : 'yellow'],
        ['Time in current job', yrs(p.employment.currentTenureMonths), (p.employment.currentTenureMonths ?? 0) >= 12 ? 'green' : 'yellow'],
        ['Residency', RESIDENCY_LONG[String(p.applicant.residency)]],
      ],
    },
    income: {
      sub: `${formatAUD(inc.assessedAnnual)} a year · ${p.income.entries.map(e => e.label).join(', ') || 'no income added'}`,
      fields: [
        ['Yearly income before tax', formatAUD(inc.assessedAnnual), inc.status === 'verified' ? 'green' : 'yellow'],
        ['Monthly income before tax', formatAUD((inc.assessedAnnual ?? 0) / 12)],
        ['Income sources', String(p.income.entries.length)],
        ['Payslip check', VERIFICATION_LABEL[String(inc.status)], inc.status === 'verified' ? 'green' : 'yellow'],
      ],
    },
    assets: {
      sub: `${formatAUD(assets)} in assets · ${formatAUD(debts)} in debts`,
      fields: [
        ['Total assets', formatAUD(assets), 'green'],
        ['Total debts', formatAUD(debts)],
        ['Net position', formatAUD(netAssets), netAssets >= 0 ? 'green' : 'yellow'],
        ['Monthly debt repayments', formatAUD(svc?.commitmentsMonthly)],
      ],
    },
    expenses: {
      sub: `${formatAUD(declared)} a month · benchmark ${formatAUD(hem)}`,
      fields: [
        ['What you told us (monthly)', formatAUD(declared), hem === null || declared >= hem ? undefined : 'yellow'],
        ['Benchmark for a household like yours', formatAUD(hem)],
        ['Amount used in your estimate', formatAUD(svc?.livingUsed)],
        ['Yearly total', formatAUD(svc?.livingUsed === null || svc?.livingUsed === undefined ? null : svc.livingUsed * 12)],
      ],
    },
  };
  return cards.map(c => (live[c.id] ? { ...c, ...live[c.id] } : c));
}

/** Before the first estimate (or while the API is unreachable). */
function pendingServiceability(estimate: EstimateState): Serviceability {
  const offline = estimate.status === 'error';
  return {
    pill: offline ? 'Not available' : 'Checking…', pillCls: 'yellow',
    narrative: offline ? "<strong>I can't load your estimate right now, so I'll keep trying.</strong> Your answers are safe and you can keep going." : "I'm checking your application against our lenders…",
    dtiVal: '…', dtiFill: '0%', dtiNote: '', surplus: '…', surplusOk: true, matches: '…', incomeAnnual: '…', incomeSub: '',
  };
}

/** Live serviceability summary from the API's assessment. */
function buildServiceability(a: CustomerAssessment): Serviceability {
  if (a.business) return buildBusinessServiceability(a, a.business);
  const h = a.headline;
  const s = a.serviceability;
  const status = h?.status ?? 'grey';
  const pillCls = HEADLINE_PILL_CLS[status] ?? 'red';
  const pill = HEADLINE_PILL[status] ?? 'Not affordable as entered';
  const dsr = Math.max(0, Math.min(100, s?.dsr ?? 0));
  const best = a.cards?.[0];
  const narrative = best
    ? `I've checked your application against <strong>${a.counts.panel} loans</strong>. ${a.income.status === 'unverified' ? "I used the income <strong>you told us</strong>, which we'll check against your payslips." : 'I used your income <strong>as shown on your payslips</strong>.'} I used your living expenses or a standard benchmark, whichever is higher, and tested the new loan at a higher rate. <strong>${a.counts.matches}</strong> ${a.counts.matches === 1 ? 'loan' : 'loans'} may suit you.`
    : a.recommendation.status === 'incomplete'
      ? `<strong>I need your income details.</strong> ${a.recommendation.suggestion ?? ''}`
      : `<strong>None of our lenders can help with the details as entered.</strong> ${a.recommendation.suggestion ?? ''}`;
  return {
    pill, pillCls, narrative,
    dtiVal: `${dsr.toFixed(0)}%`,
    dtiFill: `${dsr}%`,
    dtiNote: `<strong>${dsr.toFixed(0)}% of your income goes to debt repayments.</strong> That's <strong>${formatAUD(h?.debtRepayments)} a month</strong>, including this loan, out of <strong>${formatAUD(s?.grossMonthly)} a month</strong> before tax. After tax, living expenses and all your repayments, I estimate you'd have <strong>${formatAUD(s?.surplus)} a month</strong> left over${best ? `, based on what ${best.displayName} looks for` : ''}.`,
    surplus: formatAUD(s?.surplus),
    surplusOk: s?.surplusOk ?? false,
    matches: `${a.counts.matches} of ${a.counts.panel}`,
    incomeAnnual: formatAUD(a.income.assessedAnnual),
    incomeSub: a.income.status === 'unverified' ? 'Your figure, still to be checked' : a.income.status === 'verified' ? 'Matches your payslips' : 'Checked, with small differences',
  };
}

export function SummaryScreen() {
  const { state, assessment, estimate, next, prev, goTo } = useApp();
  const SERVICEABILITY = useMemo(() => (assessment ? buildServiceability(assessment) : pendingServiceability(estimate)), [assessment, estimate]);
  const netAssets = useMemo(() => {
    let assets = 0;
    Object.entries(state.assetsData || {}).forEach(([id, d]) => {
      if (!state.assets?.[id]) return;
      Object.values(d.items || {}).forEach(it => { assets += parseCurrency(it.marketValue ?? it.currentValue); });
    });
    const debts = (assessment?.profile.liabilities ?? []).reduce((t, l) => t + (l.balance ?? 0), 0);
    return assets - debts;
  }, [state.assetsData, state.assets, assessment]);

  // Navigates to the screen matching a SCREENS id string.
  // Uses the centralized SCREENS config — no hardcoded indexes.
  const handleEdit = useCallback(
    (screenId: string | undefined) => {
      const idx = SCREENS.findIndex((s) => s.id === screenId);
      if (idx !== -1) goTo(idx);
    },
    [goTo],
  );

  // Sum current balances of eligible liabilities where consolidate === true.
  // Real estate (realEstateLinks + homeloan liabilityData) is excluded — not eligible for consolidation.
  const totalConsolidation = useMemo(() => {
    let total = 0;
    Object.entries(state.liabilitiesData || {}).forEach(
      ([typeId, liabType]) => {
        if (typeId === "homeloan") return;
        Object.values(liabType.items || {}).forEach((item) => {
          if (item.consolidate) total += parseCurrency(item.currentBalance);
        });
      },
    );
    return total;
  }, [state.liabilitiesData]);

  // Build snap card list — always inject the Consolidate row into Assets & Liabilities.
  const snapCards = useMemo(
    () => !assessment ? SNAP_CARDS.map(c => ({ ...c, sub: estimate.status === 'error' ? "Can't load this right now. Trying again…" : 'Loading…', fields: [] })) :
      assessment.business ? businessSnapCards(assessment, assessment.business) :
      liveSnapCards(SNAP_CARDS, assessment, netAssets).map((snap) => {
        if (snap.id !== "assets") return snap;
        return {
          ...snap,
          fields: [
            ...snap.fields,
            [
              "Debts to combine into this loan",
              formatAUD(totalConsolidation),
              totalConsolidation > 0 ? "yellow" : undefined,
            ],
          ],
        };
      }),
    [totalConsolidation, assessment, netAssets, estimate.status],
  );

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep("summary")} · Final summary`}
        title="Final"
        titleGradient="summary"
        sub={
          <>
            <span className="sh-sub-row">
              <ClipboardList
                size={13}
                style={{ color: "rgba(16,185,129,0.85)" }}
              />
              <span>Check your application before you see your matches.</span>
            </span>
            <span className="sh-sub-row">
              <Pencil size={13} style={{ color: "var(--hover)" }} />
              <span>You can edit any section.</span>
            </span>
          </>
        }
      />

      <div className={`anika-hero${estimate.updating ? ' est-updating' : ''}`} aria-busy={estimate.updating}>
        <div className="ah-top">
          <div className="ah-row">
            <div className="ah-left">
              <div className="ap-avatar-wrap">
                <div className="ap-avatar-ring" />
                <div className="ap-avatar">
                  <img
                    src={anikaLogo}
                    alt="Anika, our AI assistant"
                    className="ap-avatar-logo"
                  />
                </div>
              </div>
              <div className="ah-content">
                <div className="ah-title">Anika's estimate</div>
                {/* Badge shown only on mobile — sits between title and narrative */}
                <div className="ah-badge-col ah-badge-mobile">
                  <SvcPill variant={SERVICEABILITY.pillCls}>
                    {SERVICEABILITY.pill}
                  </SvcPill>
                  <div className="text-small text-border2">
                    Affordability
                  </div>
                </div>
                <div
                  className="ah-narrative"
                  dangerouslySetInnerHTML={{ __html: SERVICEABILITY.narrative }}
                />
              </div>
            </div>
            {/* Badge shown only on desktop — pinned to far right of card */}
            <div className="ah-badge-col ah-badge-desktop">
              <SvcPill variant={SERVICEABILITY.pillCls}>
                {SERVICEABILITY.pill}
              </SvcPill>
              <div className="text-small text-border2">
                Affordability
              </div>
            </div>
          </div>

          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-lbl">{SERVICEABILITY.incomeLabel ?? 'Yearly income'}</div>
              <div className="metric-val">{SERVICEABILITY.incomeAnnual}</div>
              <div className="metric-sub" style={{ color: (SERVICEABILITY.business ? !SERVICEABILITY.incomeOk : (assessment?.income.status ?? 'unverified') === 'unverified') ? "var(--yellow)" : "var(--green)" }}>
                {SERVICEABILITY.incomeSub}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-lbl">{SERVICEABILITY.surplusLabel ?? 'Left over each month'}</div>
              <div className="metric-val" style={{ color: SERVICEABILITY.surplusOk ? "var(--green)" : "var(--red)" }}>
                {SERVICEABILITY.surplus}
              </div>
              <div className="metric-sub" style={{ color: "var(--green)" }}>
                After all your costs
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-lbl">{SERVICEABILITY.netLabel ?? 'Net assets'}</div>
              <div className="metric-val">{formatAUD(SERVICEABILITY.netAssetsOverride ?? netAssets)}</div>
              <div className="metric-sub" style={{ color: (SERVICEABILITY.netAssetsOverride ?? netAssets) >= 0 ? "var(--green)" : "var(--yellow)" }}>
                {(SERVICEABILITY.netAssetsOverride ?? netAssets) >= 0 ? 'What you own minus what you owe' : 'You owe more than you own'}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-lbl">Your matches</div>
              <div className="metric-val" style={{ color: "var(--green)" }}>
                {SERVICEABILITY.matches}
              </div>
              <div className="metric-sub">
                Loans that may suit you
              </div>
            </div>
          </div>
        </div>

        <div className="ah-bottom">
          <div>
            <div className="flex-between" style={{ marginBottom: 8 }}>
              <span className="text-small text-border2">
                {SERVICEABILITY.dtiLabel ?? 'Income going to repayments'}
              </span>
              <span className="text-strong" style={{ color: "var(--green)" }}>
                {SERVICEABILITY.dtiVal}
              </span>
            </div>
            <div className="dti-track">
              <div
                className="dti-fill"
                style={{ width: SERVICEABILITY.dtiFill }}
              />
            </div>
          </div>
          <div
            className="dti-narrative"
            dangerouslySetInnerHTML={{ __html: SERVICEABILITY.dtiNote }}
          />
        </div>
      </div>

      {assessment?.recommendation.status === 'no_match' && !assessment.noPolicy && <AnikaNoMatch a={assessment} />}

      {snapCards.map((snap) => (
        <SnapCard
          key={snap.id}
          icon={snap.icon}
          title={snap.title}
          sub={snap.sub}
          fields={snap.fields}
          missing={(SNAP_SCREENS[snap.id] ?? []).reduce((n, id) => n + missingFor(id, state, assessment).length, 0)}
          onEdit={snap.screenId ? () => handleEdit(snap.screenId) : undefined}
        />
      ))}

      <div className="card submit-card">
        <div className="submit-card-content">
          <div className="text-strong">Ready to see your matches?</div>
          <div className="text-small text-border2">
            Anika will compare your application with our lenders. Your matches
            will be ready in seconds.
          </div>
          <div className="text-small text-border2 submit-trust">
            <div className="submit-trust-text">
              <p className="submit-trust-text">
                <ShieldCheck size={13} className="submit-trust-icon" />
                Seeing your matches uses a check that doesn't affect your credit
                score. A full credit check only happens after you choose a lender.
              </p>
            </div>
          </div>
        </div>
      </div>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>See my matches →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
