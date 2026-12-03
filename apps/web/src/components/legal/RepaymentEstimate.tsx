import { useState } from 'react';
import { ChevronDown, Scale, Info } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { repaymentDisclosure, LICENSEE } from '../../data/legalDisclosures';
import { cn } from '../../utils/cn';
import { useRepaymentEstimate } from './useRepaymentEstimate';
import { useApp } from '../../context/AppContext';
import { LowestRateNote, MarketLowWhy } from '../ui/RateCompare';
import { aud } from '../../utils/format';
import type { RepaymentEstimateInput } from '../../data/legalDisclosures';
import type { RepaymentFrequencyId } from '../../utils/format';

export interface RepaymentDisclaimerProps {
  est: RepaymentEstimateInput;
  compact?: boolean;
  legalOnly?: boolean;
}

export interface RepaymentEstimateProps {
  frequency?: RepaymentFrequencyId;
}
import '../forms/FormField.css';
import './RepaymentEstimate.css';

/** Anika's plain-English explanation + the full Australian disclosure. */
export function RepaymentDisclaimer({ est, compact = false, legalOnly = false }: RepaymentDisclaimerProps) {
  const [open, setOpen] = useState(false);
  const d = repaymentDisclosure(est);
  return (
    <div className={`rd${compact ? ' rd-compact' : ''}`}>
      {!legalOnly && <div className="rd-anika">
        <img src={anikaLogo} alt="" className="rd-av" />
        <div>
          <div className="rd-who">Anika explains this estimate</div>
          <p>{d.anika}</p>
        </div>
      </div>}
      <button type="button" className={`rd-toggle${legalOnly ? ' rd-toggle-0' : ''}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Scale size={13} /> {open ? 'Hide' : 'Read'} the full legal disclaimer <ChevronDown size={13} className={cn('rd-chev', open && 'on')} />
      </button>
      {open && (
        <div className="rd-legal">
          {d.sections.map(s => (
            <section key={s.title} className={s.emphasis ? 'rd-em' : ''}>
              <h5>{s.title}</h5>
              <p>{s.body}</p>
            </section>
          ))}
          {LICENSEE.sample && <div className="rd-cfg"><Info size={12} aria-hidden="true" /> Sample licensee details for testing. A live build always shows the real ones.</div>}
        </div>
      )}
    </div>
  );
}

/** Repayment box for the loan-details screens. Neutral until a term is chosen and Anika can estimate a lender's rate (PF-6). */
export function RepaymentEstimate({ frequency = 'weekly' }: RepaymentEstimateProps) {
  const est = useRepaymentEstimate(frequency);
  const { estimate, state, assessment } = useApp();
  const suffix = ({ weekly: 'week', fortnightly: 'fortnight', monthly: 'month' } as const)[frequency];
  // No sample rate next to Anika Live's rates: until there's a term and a lender estimate, say what's needed instead.
  const waiting = !state.loanTerm
    ? 'Choose a loan term and Anika will estimate your repayments.'
    : !est
      ? (estimate.status === 'error' ? "We can't show an estimate right now. We'll keep trying." : 'Anika is working out your estimate…')
      : !est.predicted || !est.termMonths
        ? "Anika will estimate your repayments once she can match you with a lender. Keep going."
        : null;
  if (waiting || !est) {
    return (
      <div className="re">
        <div className="repay-box re-empty" role="status" aria-busy={estimate.status === 'loading'}>
          <div>
            <div className="rb-label">Estimated repayment</div>
            <div className="rb-sub">{waiting}</div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="re">
      <div className={`repay-box${estimate.updating ? ' est-updating' : ''}`} aria-busy={estimate.updating}>
        <div>
          <div className="rb-label">Estimated {est.frequencyLabel.toLowerCase()} repayment*</div>
          <div className="rb-sub">Based on Anika's estimate for {est.lender}</div>
        </div>
        <div>
          <div className="re-fig"><sup>$</sup>{Math.round(est.repayment).toLocaleString('en-AU')}<em> a {suffix}*</em></div>
          {/* The other figure too: repayments are always dollar amounts, and the term is its own item. */}
          <div className="rb-also">{frequency === 'monthly' ? `${aud(est.weekly)} a week*` : `${aud(est.monthly)} a month*`}{est.termLabel ? <> · Term {est.termLabel}</> : null}</div>
          <div className="rb-rate">
            {est.rate.toFixed(2)}% p.a.{!est.business && est.comp ? <> · comparison {est.comp.toFixed(2)}% p.a.*</> : est.business ? ' · business loan' : ''}
          </div>
          <LowestRateNote note={est.lowestNote} aboveLowest={est.aboveLowest} className="rb-low" />
        </div>
      </div>
      {est.lowestNote && <MarketLowWhy low={assessment?.marketLow} className="re-mlow" />}
      <RepaymentDisclaimer est={est} />
    </div>
  );
}
