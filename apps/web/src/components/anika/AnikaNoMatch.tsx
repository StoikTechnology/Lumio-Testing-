import { useId, useState } from 'react';
import { ArrowRight, Check, Loader2, MessageCircle, Sparkles } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { Button } from '../common/Button';
import { useApp } from '../../context/AppContext';
import { SCREENS, screenIndex } from '../../constants/screens';
import { syncScreen } from '../../integrations/lumio/client';
import { jumpTo } from '../forms/missingFields';
import { cn } from '../../utils/cn';
import type { CustomerAssessment, CustomerWhatIf } from '../../integrations/lumio/types';
import { patchFor } from './whatIfPatch';
import './AnikaNoMatch.css';

/** Where each change lives on its screen (scrolled to when the customer opens it). */
const TARGET: Record<CustomerWhatIf['id'], string | RegExp> = {
  amount: /price|loan amount/i,
  deposit: /deposit/i,
  term: '[data-req="loan-term"]',
  consolidate: '[data-req="liabilities"]',
  joint: '[data-req="joint"]',
};

/** Scroll to a change: a selector, or the slider whose label matches. */
function showChange(id: CustomerWhatIf['id']): void {
  const t = TARGET[id];
  if (typeof t === 'string') { jumpTo(t); return; }
  const label = Array.from(document.querySelectorAll<HTMLLabelElement>('.range-label')).find(l => t.test(l.textContent ?? ''));
  if (label?.htmlFor) jumpTo(`#${CSS.escape(label.htmlFor)}`);
}

export interface AnikaNoMatchProps {
  a: CustomerAssessment;
  /** Anika Live (rail and sheet): tighter, no lead paragraph. */
  compact?: boolean;
  className?: string;
}

/**
 * When no lender matches (recommendation no_match): Anika's suggestions, each the engine's own what-if
 * (with how many loan options would then fit), one tap to try it, and a way to ask a Lumio Finance
 * broker to review the application. Nothing here promises approval: every lender still assesses it.
 */
export function AnikaNoMatch({ a, compact = false, className }: AnikaNoMatchProps) {
  const { state, updateState, goTo, estimate } = useApp();
  const [tried, setTried] = useState<string | null>(null);
  const titleId = useId();
  const rec = a.recommendation;
  const ideas = rec.whatIfs;
  const here = SCREENS[state.currentScreen]?.id;
  const requested = !!state.reviewRequested;
  const hasContact = !!(state.email || state.mobile);

  const tryIt = (w: CustomerWhatIf) => {
    const patch = patchFor(w, state);
    const nextState = { ...state, ...patch };
    updateState(patch);
    setTried(w.id);
    const idx = screenIndex(w.screen);
    if (w.id === 'joint') {
      // Their details are needed: open the screen with the question on it.
      if (here !== w.screen) goTo(idx);
      window.setTimeout(() => showChange(w.id), 450);
      return;
    }
    // Answers on a screen already completed are saved there now, so the record matches the new estimate.
    if (here !== w.screen && state.completedScreens.includes(idx)) syncScreen(w.screen, nextState).catch(() => {});
  };

  const askReview = () => {
    const reviewRequested = { at: new Date().toISOString(), screen: here ?? 'lenders', reason: 'no_match' as const };
    updateState({ reviewRequested });
    // Saved with the application now when the summary has been saved; otherwise with the next screen saved.
    if (state.completedScreens.includes(screenIndex('summary'))) syncScreen('summary', { ...state, reviewRequested }).catch(() => {});
  };

  const otherChanges = [
    { id: 'loan', label: 'Change the amount, term or deposit', screen: 'loandetails' },
    { id: 'income', label: 'Check your income', screen: a.business ? 'financials' : 'income' },
    { id: 'debts', label: 'Check your debts', screen: a.business ? 'businessal' : 'liabilities' },
  ].filter(x => screenIndex(x.screen) !== -1 && x.screen !== here);

  return (
    <section className={cn('anm', compact && 'anm--compact', className)} aria-labelledby={titleId} data-anika="no-match">
      <header className="anm-head">
        <img src={anikaLogo} alt="" className="anm-av" />
        <div>
          <h2 id={titleId} className="anm-title">Here's what could help</h2>
          <p className="anm-sub">Anika, our AI assistant, checked what would change your matches.</p>
        </div>
      </header>

      {!compact && rec.suggestion && <p className="anm-lead">{rec.suggestion}</p>}

      {ideas.length > 0 ? (
        <ul className="anm-list">
          {ideas.map(w => {
            const done = tried === w.id;
            return (
              <li key={w.id} className={cn('anm-item', done && 'anm-item--done')} data-whatif={w.id}>
                <Sparkles size={15} className="anm-ico" aria-hidden="true" />
                <div className="anm-body">
                  <div className="anm-item-title">{w.title}</div>
                  <p className="anm-item-detail">{w.detail}</p>
                  {done && (
                    <p className="anm-status" role="status">
                      {estimate.updating
                        ? <><Loader2 size={13} className="anm-spin" aria-hidden="true" /> I've made that change. Checking our lenders again…</>
                        : <><Check size={13} aria-hidden="true" /> I've made that change.{' '}
                          <button type="button" className="anm-link" onClick={() => { goTo(screenIndex(w.screen)); window.setTimeout(() => showChange(w.id), 450); }}>See it or change it</button></>}
                    </p>
                  )}
                </div>
                <Button variant="secondary" size="sm" className="anm-try" onClick={() => tryIt(w)} disabled={done && estimate.updating}
                  aria-label={`Try this: ${w.title}`}>
                  Try this
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="anm-none">I couldn't find one change that would let a lender fit on its own. You can change your answers and I'll check again straight away.</p>
      )}

      {otherChanges.length > 0 && (
        <div className="anm-other">
          <span className="anm-other-lbl">Other answers you can change</span>
          <div className="anm-other-actions">
            {otherChanges.map(x => (
              <Button key={x.id} variant="ghost" size="sm" iconRight={ArrowRight} onClick={() => goTo(screenIndex(x.screen))}>{x.label}</Button>
            ))}
          </div>
        </div>
      )}

      <div className="anm-broker">
        <MessageCircle size={16} className="anm-ico" aria-hidden="true" />
        <div className="anm-body">
          <div className="anm-item-title">Talk to a Lumio Finance broker</div>
          {requested ? (
            <p className="anm-item-detail" role="status">
              <Check size={13} aria-hidden="true" /> We've added your request to your application. A broker will look at it
              {hasContact ? ' and contact you.' : ' once you add your contact details on Your profile.'}
            </p>
          ) : (
            <p className="anm-item-detail">A broker can look at your whole situation, including lenders that only give rates by quote. Asking doesn't affect your credit score.</p>
          )}
        </div>
        {!requested && <Button variant="secondary" size="sm" className="anm-try" onClick={askReview}>Ask us to review my application</Button>}
      </div>
      <p className="anm-fine">These are estimates, not offers. Each lender assesses your application before deciding.</p>
    </section>
  );
}
