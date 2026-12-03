import { useId, useState } from 'react';
import { CheckCircle2, Circle, CircleDot, HelpCircle } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { useApp } from '../../context/AppContext';
import { screenIndex } from '../../constants/screens';
import { useLumioSync } from '../../integrations/lumio/useLumioSync';
import { useVerification } from '../../screens/documents/useVerification';
import { guideSteps } from './applicationSteps';
import type { GuideFacts, GuideStepState } from './applicationSteps';
import { Sheet } from '../ui/Sheet';
import { cn } from '../../utils/cn';
import './ApplicationGuide.css';

/** Guide facts for the application in this tab (API status where it exists). */
function useGuideFacts(): GuideFacts {
  const { state, assessment } = useApp();
  const sync = useLumioSync();
  const v = useVerification();
  const lendersIdx = screenIndex('lenders');
  const submitted = sync.submitted || sync.applicationStatus === 'submitted';
  const chosen = assessment?.cards?.find(c => c.id === state.selectedLender)?.displayName ?? sync.submittedOffer?.displayName ?? null;
  return {
    toldUs: state.currentScreen >= lendersIdx || state.completedScreens.includes(screenIndex('summary')),
    submitted,
    lender: submitted ? chosen : null,
    account: v.states.account === 'done',
    docsDone: v.states.documents === 'done',
    docsTotal: v.progress.total,
    docsUploaded: v.progress.done,
    bankDone: v.states.bank === 'done',
  };
}

const ICON = { done: CheckCircle2, current: CircleDot, upcoming: Circle } as const;
const STATE_TEXT: Record<GuideStepState, string> = { done: 'done', current: 'you are here', upcoming: 'still to come' };

export interface ApplicationGuideProps {
  /** Show each step's explanation only for the current step (Dashboard, Verification status). */
  compact?: boolean;
  className?: string;
  /** Heading level for the title (the Sheet has its own title). */
  showTitle?: boolean;
}

/** Anika's "Your application, step by step": a compact timeline of where the customer is and what happens next. */
export function ApplicationGuide({ compact = false, className, showTitle = true }: ApplicationGuideProps) {
  const steps = guideSteps(useGuideFacts());
  const titleId = useId();
  const current = steps.find(s => s.state === 'current');
  return (
    <section className={cn('ag', compact && 'ag--compact', className)} aria-labelledby={showTitle ? titleId : undefined} aria-label={showTitle ? undefined : 'Your application, step by step'} data-guide="application">
      {showTitle && (
        <header className="ag-head">
          <img src={anikaLogo} alt="" className="ag-av" />
          <div>
            <h2 id={titleId} className="ag-title">Your application, step by step</h2>
            <p className="ag-sub">{current ? `You're up to: ${current.title}.` : 'Every step so far is done.'} I'll explain each step as you go.</p>
          </div>
        </header>
      )}
      <ol className="ag-steps">
        {steps.map(s => {
          const I = ICON[s.state];
          const showWhat = !compact || s.state === 'current';
          return (
            <li key={s.id} className={cn('ag-step', `ag-step--${s.state}`)} data-step={s.id} aria-current={s.state === 'current' ? 'step' : undefined}>
              <I size={16} className="ag-ico" aria-hidden="true" />
              <div className="ag-body">
                <div className="ag-step-title">
                  {s.title}
                  {s.optional && <span className="ag-opt"> · Optional</span>}
                  <span className="sr-only">, {STATE_TEXT[s.state]}</span>
                </div>
                {s.detail && <div className="ag-detail">{s.detail}</div>}
                {showWhat && <p className="ag-what">{s.what}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="ag-fine">Timings are a guide only. Approval is always the lender's decision.</p>
    </section>
  );
}

/** "How does this work?": opens the guide in a Sheet (from Anika Live and Anika's panels). */
export function ApplicationGuideLink({ className, label = 'How does this work?' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={cn('ag-link', className)} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <HelpCircle size={14} aria-hidden="true" /> {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Your application, step by step"
        description="Anika, our AI assistant, explains where you're up to and what happens next." className="ag-sheet" size="md">
        {open && <ApplicationGuide showTitle={false} />}
      </Sheet>
    </>
  );
}
