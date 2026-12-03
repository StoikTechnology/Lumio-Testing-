import { BarChart2, Sparkles, AlertTriangle, Loader2, CloudOff, SearchX, Info } from "lucide-react";
import { useEffect, useState } from 'react';
import { AnikaNoMatch } from "../components/anika/AnikaNoMatch";
import { ApplicationGuideLink } from "../components/anika/ApplicationGuide";
import { MarketLowWhy } from "../components/ui/RateCompare";
import { fetchAnika } from '../integrations/lumio/client';
import { useApp } from "../context/AppContext";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { AnikaPanel } from "../components/common/AnikaPanel";
import { LenderOffer } from "../components/ui/LenderOffer";
import { BtnPrimary, BtnGhost, BtnRow } from "../components/common/Button";
import { getStep } from "../constants/screens";
import { aud, fixed } from "../utils/format";
import { RepaymentDisclaimer } from "../components/legal/RepaymentEstimate";
import { useRepaymentEstimate } from "../components/legal/useRepaymentEstimate";
import type { CustomerAssessment } from "../integrations/lumio/types";
import "./LendersScreen.css";


/** Anika's summary of the matches (template; the API's Anika explanation replaces it when available). */
function anikaSummary(a: CustomerAssessment) {
  const { recommendation: rec, counts, income } = a;
  const best = a.cards?.[0];
  if (rec.status === 'quote') {
    return `${rec.headline}. ${rec.suggestion ?? ''}`;
  }
  if (rec.status === 'incomplete') {
    return a.business
      ? `${rec.headline ?? ''}. Add your turnover and net profit on the Business financials screen. Then I'll check what each lender looks for and how well the business covers its repayments.`
      : `${rec.headline}. Add your income on the Income screen. Then I'll check what each lender looks for and whether you can comfortably afford the repayments.`;
  }
  if (a.business) {
    const svc = a.business.svc, b = a.business.profile;
    const name = b.entityName || 'the business';
    const basis = svc.mode === 'dscr'
      ? `yearly earnings of ${aud(svc.ebitda)}, which cover its repayments ${fixed(svc.dscr)} times`
      : `a check that needs fewer documents (${svc.docPath.evidence?.[0] ?? 'your business records'})`;
    if (!best) return `I checked ${name} against ${counts.panel} business loans, using ${basis}. None of them suit the details as entered. ${rec.suggestion ?? ''}`;
    const outstanding = (b.profilesRequired ?? 0) - (b.profilesComplete ?? 0);
    const history = b.lookedUp && b.abnMonths != null ? `${b.abnMonths} months of ABN history` : "its ABN, which we'll check with the Australian Business Register";
    return `I checked ${name} against ${counts.panel} business loans. I used ${basis}, ${history} and ${b.guarantors} director guarantee${b.guarantors === 1 ? '' : 's'}. `
      + `${counts.matches} ${counts.matches === 1 ? 'loan may suit' : 'loans may suit'} the business${counts.declined ? ` and ${counts.declined} ${counts.declined === 1 ? "doesn't" : "don't"}` : ''}. `
      + `Your top match is ${best.displayName} at an estimated ${best.rate}. `
      + `${outstanding > 0 ? `We still need ${outstanding} director profile${outstanding === 1 ? '' : 's'} before your application goes to the lender. ` : ''}`
      + 'The lender sets the final rate and decides on approval after its own assessment.';
  }
  const incomeLine = income.status === 'unverified'
    ? `the income you told us, ${aud(income.assessedAnnual)} a year, which we'll check against your payslips`
    : `your income of ${aud(income.assessedAnnual)} a year, as shown on your payslips`;
  if (!best) {
    return `I compared your application with what each lender looks for, across ${counts.panel} loans. None of them suit the details as entered yet. Below is what could change that.`;
  }
  const shown = Math.min(3, counts.matches);
  return `I compared ${incomeLine} with what each lender looks for, across ${counts.panel} loans. ${shown === 1 ? "Here's your top match." : `Here are your top ${shown}.`} `
    + `${best.displayName} comes out on top at an estimated ${best.rate}, about ${aud(best.weekly)} a week or ${aud(best.monthly)} a month. Choose the one that suits you. The lender confirms the final rate after its own assessment.`;
}

export function LendersScreen() {
  const [anikaText, setAnikaText] = useState<string | null>(null);
  const { prev, next, assessment, estimate, state, updateState } = useApp();
  const est = useRepaymentEstimate('weekly');
  const cards = assessment?.cards ?? [];
  const top = cards.slice(0, 3);
  const chosen = top.find(c => c.id === state.selectedLender);
  const panel = assessment?.counts.panel;
  // No match (PF-3): an empty state with the reasons and what to change, and no Continue.
  const noMatch = !!assessment && !top.length && !assessment.noPolicy;
  // Anika's LLM explanation of the saved matches (refreshed when the estimate changes). Not for "no match":
  // the template there explains what to change, without talking about payslips.
  useEffect(() => { if (assessment?.ranAt && !noMatch) fetchAnika('matches').then(r => r?.text && setAnikaText(r.text)); }, [assessment?.ranAt, noMatch]);
  // The top pick isn't always the cheapest (PF-2): say why when a lower repayment is further down.
  const cheaper = top.length > 1 ? top.slice(1).reduce<(typeof top)[number] | null>((m, c) => (c.weekly < (m ?? top[0]).weekly - 0.5 ? c : m), null) : null;

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep("lenders")} · Your matches`}
        title="Your"
        titleGradient="matches"
        sub={
          <>
            <span className="sh-sub-row">
              <BarChart2 size={13} style={{ color: "var(--hover)" }} />
              <span>{panel === undefined ? 'Anika, our AI assistant, is checking our lenders to find up to 3 loans that suit you best.' : top.length ? `Anika, our AI assistant, checked ${panel} loans and picked up to 3 that suit you best.` : `Anika, our AI assistant, checked ${panel} loans. None of them suit the details as entered.`}</span>
            </span>
            <span className="sh-sub-row">
              <Sparkles size={13} style={{ color: "var(--hover)" }} />
              <span>{panel !== undefined && !top.length ? 'You can go back and change your answers, for example the amount, term or deposit.' : 'Choose one to continue. A full credit check only happens after you choose a lender.'}</span>
            </span>
          </>
        }
      />

      {assessment ? (
        <>
          <AnikaPanel key={(noMatch ? null : anikaText) ?? assessment.recommendation.headline ?? ''} message={(noMatch ? null : anikaText) ?? anikaSummary(assessment)} thinkingMs={600} />
          <ApplicationGuideLink className="lo-guide" />
        </>
      ) : (
        <div className="lenders-loading" role="status">
          {estimate.status === 'error'
            ? <><CloudOff size={15} /> We can't load your matches right now. We'll keep trying.</>
            : <><Loader2 size={15} className="lenders-spin" /> Anika is finding your matches…</>}
        </div>
      )}

      {top.length > 0 && (
        <div className={`lo-grid${estimate.updating ? ' est-updating' : ''}`} role="radiogroup" aria-label="Choose a lender" aria-busy={estimate.updating}>
          {top.map((c, i) => (
            <LenderOffer key={c.id} offer={c} rank={i + 1} selected={state.selectedLender === c.id}
              onSelect={() => updateState({ selectedLender: c.id, blocked: null })} />
          ))}
        </div>
      )}

      {top.length > 0 && <MarketLowWhy low={assessment?.marketLow} className="lo-mlow" />}

      {cheaper && (
        <p className="lo-why-first" role="note">
          <Info size={14} aria-hidden="true" />
          <span>
            <strong>Why {top[0].displayName} is first:</strong> Anika ranks loans on more than the repayment. She also weighs how likely
            approval is, how well you fit the lender's rules, the fees and the documents each lender needs. {cheaper.displayName} has a lower
            estimated repayment ({aud(cheaper.weekly)} a week), so choose it if the repayment matters most to you.
          </span>
        </p>
      )}

      {noMatch && (
        <>
          <section className="lo-empty" aria-labelledby="lo-empty-title">
            <SearchX size={22} aria-hidden="true" />
            <h2 id="lo-empty-title">None of our lenders match these details yet</h2>
            {assessment.recommendation.headline && <p className="lo-empty-lead">{assessment.recommendation.headline}{/[.!?]$/.test(assessment.recommendation.headline) ? '' : '.'}</p>}
            {assessment.recommendation.conditions.length > 0 && (
              <ul>{assessment.recommendation.conditions.map(c => <li key={c}>{c}</li>)}</ul>
            )}
          </section>
          {/* Anika's suggestions: the engine's what-ifs, one tap to try each, and a broker review (PF-3). */}
          <AnikaNoMatch a={assessment} />
        </>
      )}

      {assessment?.noPolicy && (
        <div className="declined-panel quote-panel">
          <div className="declined-head" style={{ cursor: 'default' }}>
            <AlertTriangle size={15} />
            <span>This loan is priced by quote. Here's what happens next.</span>
          </div>
          <div className="declined-list">
            <div className="declined-row">
              <div className="declined-name">{assessment.recommendation.headline}</div>
              <ul>
                {assessment.recommendation.suggestion && <li>{assessment.recommendation.suggestion}</li>}
                {assessment.recommendation.conditions.map(c => <li key={c}>{c}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {top.length > 0 && est && <RepaymentDisclaimer est={est} />}

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        {!noMatch && <BtnPrimary onClick={next}>{chosen ? `Continue with ${chosen.displayName} →` : 'Continue →'}</BtnPrimary>}
      </BtnRow>
    </div>
  );
}
