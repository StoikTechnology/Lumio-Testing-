import { CheckCircle2, AlertCircle, Circle, Clock, Loader2, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { Button, BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { getStep, screenIndex } from '../constants/screens';
import { useVerification } from './documents/useVerification';
import type { CheckState } from './documents/useVerification';
import { cn } from '../utils/cn';
import { ApplicationGuide } from '../components/anika/ApplicationGuide';
import './VerificationStatusScreen.css';

const STATE_TEXT: Record<CheckState, string> = {
  done: 'Done', todo: 'To do', review: 'Being reviewed', optional: 'Optional', unknown: 'Checking…',
};

function StateIcon({ s }: { s: CheckState }) {
  if (s === 'done') return <CheckCircle2 size={20} className="vstat-ico vstat-ico--done" aria-hidden="true" />;
  if (s === 'review') return <Clock size={20} className="vstat-ico vstat-ico--review" aria-hidden="true" />;
  if (s === 'todo') return <AlertCircle size={20} className="vstat-ico vstat-ico--todo" aria-hidden="true" />;
  if (s === 'unknown') return <Loader2 size={20} className="vstat-ico vstat-spin" aria-hidden="true" />;
  return <Circle size={20} className="vstat-ico" aria-hidden="true" />;
}

interface Row { key: string; title: string; detail: ReactNode; state: CheckState; action?: { label: string; screen: string } }

/**
 * Verification status (AM-7): what has actually been checked, from the API. It never says
 * "complete" unless every check is done.
 */
export function VerificationStatusScreen() {
  const { next, prev, goTo } = useApp();
  const v = useVerification();

  const incomeDetail = v.income === 'verified' ? 'Your payslips match the income you told us.'
    : v.income === 'variance' ? 'Your payslips mostly match the income you told us. Our team will look at the difference.'
    : v.income === 'mismatch' ? "Your payslips don't match the income you told us. Our team will review them."
    : 'Upload your payslips and Anika will check them against the income you told us.';

  const rows: Row[] = [
    {
      key: 'account', title: 'Email and mobile', state: v.states.account,
      detail: v.account?.verified ? `${v.account.email ?? 'Email'} and ${v.account.mobile ?? 'mobile'} are verified.` : 'Not verified yet. We need this before we can send you updates.',
      action: v.states.account === 'todo' ? { label: 'Verify', screen: 'signup' } : undefined,
    },
    {
      key: 'documents', title: 'Required documents', state: v.states.documents,
      detail: v.progress.total
        ? `${v.progress.done} of ${v.progress.total} uploaded.${v.progress.outstanding.length ? ` Still needed: ${v.progress.outstanding.map(d => d.title).join(', ')}.` : ' Our team checks each one.'}`
        : 'No documents needed yet.',
      action: v.states.documents === 'todo' ? { label: 'Upload', screen: 'documentsupload' } : undefined,
    },
    ...(v.hasPayslipsDoc ? [{ key: 'payslips', title: 'Income check', state: v.states.payslips, detail: incomeDetail }] : []),
    {
      key: 'bank', title: 'Bank transactions', state: v.states.bank,
      detail: v.bank?.status === 'connected'
        ? `Connected${v.bank.provider.simulated ? ' (simulated: no real bank data)' : ''}.`
        : v.statements ? `${v.statements} ${v.statements === 1 ? 'statement' : 'statements'} uploaded. Our team will check them.`
        : 'Not connected. Lenders may ask for bank statements.',
      action: v.states.bank === 'optional' ? { label: 'Connect', screen: 'connectbanks' } : undefined,
    },
  ];

  const needed = rows.filter(r => r.state === 'todo').length;
  const allDone = rows.every(r => r.state === 'done' || r.state === 'optional') && !v.loading;
  const heading = v.loading ? 'Checking your details…'
    : allDone ? 'Everything we need is in'
    : needed ? `${needed} ${needed === 1 ? 'thing' : 'things'} still to do`
    : 'Some checks are being reviewed';

  return (
    <div className="screen-enter vstat-page">
      <ScreenHeader
        eyebrow={`Step ${getStep('verificationstatus')} · Verification status`}
        title="Verification"
        titleGradient="status"
        sub={<span className="sh-sub-row"><ShieldCheck size={13} className="sh-ico" /><span>What we’ve checked so far, and anything still to do.</span></span>}
      />

      <section className="vstat-card" aria-labelledby="vstat-heading">
        <h2 id="vstat-heading" className={cn('vstat-heading', allDone && 'vstat-heading--done')}>{heading}</h2>
        <p className="vstat-lead">
          {allDone
            ? 'Our credit team will review your application and contact you if they need anything else.'
            : 'You can finish these now, or later from your dashboard. Our credit team can start without them, but lenders will need them.'}
        </p>
        <ul className="vstat-list">
          {rows.map(r => (
            <li key={r.key} className={cn('vstat-row', `vstat-row--${r.state}`)} data-check={r.key}>
              <StateIcon s={r.state} />
              <div className="vstat-row-body">
                <div className="vstat-row-head">
                  <span className="vstat-row-title">{r.title}</span>
                  <span className={cn('vstat-row-state', `vstat-row-state--${r.state}`)}>{STATE_TEXT[r.state]}</span>
                </div>
                <p className="vstat-row-detail">{r.detail}</p>
              </div>
              {r.action && (
                <Button variant="secondary" size="sm" className="vstat-row-action" onClick={() => goTo(screenIndex(r.action?.screen ?? ''))}>
                  {r.action.label}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* What happens after these checks (Anika's step by step guide). */}
      <section className="vstat-card vstat-guide">
        <ApplicationGuide compact />
      </section>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Go to my dashboard →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
