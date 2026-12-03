import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp, FileCheck2, Info, Loader2, CloudOff } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { useApp } from '../../context/AppContext';
import { anikaLiveVisible } from './visibility';
import { LenderLogo } from '../ui/LenderCard';
import { aud, repaymentPair } from '../../utils/format';
import { LowestRateNote, MarketLowWhy } from '../ui/RateCompare';
import { AnikaNoMatch } from './AnikaNoMatch';
import { ApplicationGuideLink } from './ApplicationGuide';
import { cn } from '../../utils/cn';
import { RepaymentDisclaimer } from '../legal/RepaymentEstimate';
import { COMPARISON_RATE_WARNING } from '../../data/legalDisclosures';
import { Sheet, SheetCloseButton } from '../ui/Sheet';
import { useRepaymentEstimate } from '../legal/useRepaymentEstimate';
import '../ui/LenderCard.css';
import { LIKELIHOOD_FILL } from '../../constants/likelihood';
import type { CustomerAssessment, CustomerBusiness, CustomerLiveLender } from '../../integrations/lumio/types';
import type { EstimateState } from '../../types/app';
import './AnikaLive.css';

const DOC_TONE: Record<string, string> = { low: 'ok', lite: 'info', full: 'warn' };

function DocPath({ dp }: { dp: CustomerBusiness['svc']['docPath'] }) {
  return (
    <section className={cn('al-doc', `al-doc-${DOC_TONE[String(dp.id)]}`)}>
      <div className="al-doc-top">
        <FileCheck2 size={15} />
        <span>Documents needed</span>
        <strong>{dp.label}</strong>
      </div>
      <div className="al-doc-steps" aria-hidden="true">
        {(['low', 'lite', 'full'] as const).map(id => <span key={id} className={dp.id === id ? 'on' : ''}>{{ low: 'Fewest', lite: 'Fewer', full: 'Full' }[id]}</span>)}
      </div>
      <p>{dp.why}.</p>
      <div className="al-need"><b>You'll need:</b> {(dp.evidence ?? []).join(' · ')}</div>
      {dp.upgrade && <div className="al-upgrade">{dp.upgrade}</div>}
    </section>
  );
}

function LenderRow({ l, showLikelihood }: { l: CustomerLiveLender; showLikelihood: boolean }) {
  // Approval likelihood means nothing before income is entered (PF-7).
  const lk = showLikelihood ? l.likelihood : null;
  return (
    <li className="al-lender">
      <div className="al-l-top">
        <LenderLogo src={l.logo} abbr={l.abbr} logoBg={l.logoBg} />
        <div className="al-l-name">
          <strong>{l.displayName}</strong>
          <small>{l.product.split(' / ')[0]}</small>
        </div>
        {/* An interest rate is never shown without its comparison rate (DS-4). */}
        <div className="al-l-rate">
          <strong>{l.rate.toFixed(2)}% p.a.</strong>
          <small>{l.comp != null ? `comparison ${l.comp.toFixed(2)}% p.a.*` : 'estimate*'}</small>
        </div>
      </div>
      <LowestRateNote note={l.lowestNote} aboveLowest={l.aboveLowest} className="al-l-low" />
      <div className="al-l-meta">
        {/* Repayments are dollar figures (weekly and monthly, from the API); the term is its own item. */}
        <div className="al-l-repay"><span>Repayments</span><b>{repaymentPair(l.weekly, l.monthly)}</b></div>
        <div><span>Term</span><b>{l.termLabel ?? `${l.term} months`}</b></div>
        {lk && <div><span>Approval likelihood</span><b className={cn('al-band', `al-band-${lk.band}`)}>{lk.label}</b></div>}
        {l.fitLabel && <div><span>Lender fit</span><b>{l.fitLabel}</b></div>}
      </div>
      {lk && <div className="al-bar"><i className={`al-band-bg-${lk.band}`} style={{ width: `${LIKELIHOOD_FILL[lk.band]}%` }} /></div>}
    </li>
  );
}

/** Before the first estimate arrives, or while the API can't be reached (and nothing has arrived yet). */
function Waiting({ estimate }: { estimate: EstimateState }) {
  return estimate.status === 'error' ? (
    <p className="al-empty al-offline" role="status"><CloudOff size={14} /> We can't show estimates right now. We'll keep trying.</p>
  ) : (
    <p className="al-empty" role="status"><Loader2 size={14} className="al-spin" /> Anika is checking our lenders…</p>
  );
}

function Body({ a, estimate }: { a: CustomerAssessment; estimate: EstimateState }) {
  const est = useRepaymentEstimate('weekly');
  const live = a.live ?? { lenders: [], quoteOnly: [], outside: 0, completeness: 0 };
  const biz = a.business;
  const pct = Math.round(live.completeness * 100);
  const incomeKnown = biz ? !!biz.profile.financials.provided : a.profile.income.entries.length > 0;
  const compBasis = live.lenders.find(l => l.comp != null && l.compBasis)?.compBasis ?? null;
  return (
    <div className={estimate.updating ? 'est-updating' : undefined} aria-busy={estimate.updating}>
      {estimate.error && <p className="al-offline al-offline-inline" role="status"><CloudOff size={13} /> We can't update your estimate right now. We'll keep trying. Your last estimate is shown below.</p>}
      <div className="al-accuracy">
        <div><span>Estimate based on</span><strong>{pct}% of your information</strong></div>
        <div className="al-acc-bar"><i style={{ width: `${pct}%` }} /></div>
        <small>Your estimate gets more accurate as you complete each step.</small>
      </div>

      {biz && <DocPath dp={biz.svc.docPath} />}

      <h4 className="al-h4">Your matches</h4>
      {a.noPolicy ? (
        <p className="al-empty">Each lender sets its own rate for unsecured business loans. Anika works out how much you could borrow from your business cash flow. You'll see rates once lenders quote on your completed application.</p>
      ) : live.lenders.length ? (
        <>
          <ul className="al-list">{live.lenders.map(l => <LenderRow key={l.id} l={l} showLikelihood={incomeKnown} />)}</ul>
          {!incomeKnown && <p className="al-more">Approval likelihood appears once you've added {biz ? "the business's turnover and profit" : 'your income'}.</p>}
        </>
      ) : a.recommendation.status === 'no_match' ? (
        <>
          <p className="al-empty">None of our lenders match what you've entered so far.</p>
          <AnikaNoMatch a={a} compact />
        </>
      ) : (
        <p className="al-empty">Keep going. Your matches will appear once Anika has your loan and income details.</p>
      )}
      {(live.quoteOnly.length > 0 || (live.outside > 0 && live.lenders.length > 0)) && (
        <p className="al-more">
          {live.quoteOnly.length > 0 && <>{live.quoteOnly.length > 1 ? `${live.quoteOnly.length} more lenders only give rates by quote. ` : '1 more lender only gives rates by quote. '}</>}
          {/* Only worth saying when some lenders do match; otherwise the empty message above already says so. */}
          {live.outside > 0 && live.lenders.length > 0 && <>{live.outside > 1 ? `${live.outside} other lenders don't match what you've entered.` : "1 other lender doesn't match what you've entered."}</>}
        </p>
      )}

      {live.lenders.length > 0 && <MarketLowWhy low={a.marketLow} className="al-mlow" />}
      <div className="al-disclaimer">
        <Info size={13} />
        <div>
          <p><strong>*These are estimates only. They aren't your actual rate or an offer of credit.</strong> Anika estimates rates, repayments and approval likelihood from what you've entered so far and each lender's published policies. You'll see your actual rate once you've completed your application and the lender has assessed it. Checking doesn't affect your credit score.</p>
          {compBasis && <p className="al-comp-note">Comparison rates: {compBasis}. {COMPARISON_RATE_WARNING}</p>}
        </div>
      </div>
      {est && <RepaymentDisclaimer est={est} compact legalOnly />}
      <ApplicationGuideLink className="al-guide" />
    </div>
  );
}

/** "live" while estimates flow; "offline" while the API is unreachable (last result stays on screen). */
function LiveBadge({ offline }: { offline: boolean }) {
  return offline
    ? <span className="al-live al-live--offline" title="We can't update estimates right now. We'll keep trying."><i />offline</span>
    : <span className="al-live"><i />live</span>;
}

/** Weekly repayment from the API (the rail rows show the same figure). */
const weekly = (l: CustomerLiveLender) => l.weekly;

function fabLabel(a: CustomerAssessment | null, estimate: EstimateState): string {
  if (!a && estimate.status === 'error') return 'Estimates unavailable. Retrying…';
  const lenders = a?.live?.lenders ?? [];
  if (!lenders.length) return 'Anika Live';
  const from = Math.min(...lenders.map(weekly));
  return `${lenders.length} ${lenders.length > 1 ? 'matches' : 'match'} · from ${aud(from)} a week*`;
}

function Head({ offline, onClose }: { offline: boolean; onClose?: () => void }) {
  return (
    <header className="al-head">
      <div className="al-avatar"><img src={anikaLogo} alt="" /></div>
      <div>
        <div className="al-title">Anika Live <LiveBadge offline={offline} /></div>
        <div className="al-sub">Your estimated matches, updated as you go</div>
      </div>
      {onClose && <SheetCloseButton onClose={onClose} className="al-close" label="Close Anika Live" />}
    </header>
  );
}

export function AnikaLive() {
  const { state, assessment: a, estimate, flow } = useApp();
  const [open, setOpen] = useState(false);       // phone / tablet sheet
  if (!anikaLiveVisible(state, flow)) return null;
  const body = a ? <Body a={a} estimate={estimate} /> : <Waiting estimate={estimate} />;
  const offline = !!estimate.error;
  const close = () => setOpen(false);

  return (
    <>
      <aside className="al-rail" aria-label="Anika Live: your estimated matches">
        <Head offline={offline} />
        <div className="al-body">{body}</div>
      </aside>

      <button type="button" className="al-fab" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        <Sparkles size={16} aria-hidden="true" />
        <span>{fabLabel(a, estimate)}</span>
        <ChevronUp size={16} aria-hidden="true" />
      </button>
      <Sheet
        open={open}
        onClose={close}
        variant="sheet"
        ariaLabel="Anika Live: your estimated matches"
        className="al-sheet"
        header={<Head offline={offline} onClose={close} />}
        footer={<button type="button" className="al-sheet-done" onClick={close}><ChevronDown size={16} aria-hidden="true" /> Back to my application</button>}
      >
        <div className="al-sheet-body">{body}</div>
      </Sheet>
    </>
  );
}
