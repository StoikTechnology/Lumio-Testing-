import { useMemo, useState } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import { ApplicationGuide } from '../components/anika/ApplicationGuide';
import { LowestRateNote, MarketLowWhy } from '../components/ui/RateCompare';
import { Icon } from '../components/common/Icon';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { useApp } from '../context/AppContext';
import { useLumioSync } from '../integrations/lumio/useLumioSync';
import { screenIndex } from '../constants/screens';
import { aud } from '../utils/format';
import { assetTotals } from '../utils/assetTotals';
import { cn } from '../utils/cn';
import { focusDocument } from './documents/documentStore';
import { allDocs } from './documents/requiredDocs';
import type { DocStatus } from './documents/requiredDocs';
import { useVerification } from './documents/useVerification';
import { BRAND } from '../constants/brand';
import { BrandLogo } from '../components/brand/BrandLogo';
import './DashboardScreen.css';

/** Upload status → plain text (the same statuses and counting rule as Upload documents). */
const DOC_STATUS: Record<DocStatus, { label: string; cls: string }> = {
  verified:    { label: 'Checked',      cls: 'done' },
  uploaded:    { label: 'Uploaded',     cls: 'done' },
  review:      { label: 'Needs review', cls: 'review' },
  not_started: { label: 'Needed',       cls: 'todo' },
};

const SEEN_KEY = (id: string) => `ul.lumio.dashboard.seen.${id}`;
/** "Welcome back" only when this application's dashboard was opened before in this browser. */
function useReturningVisit(appId: string | null): boolean {
  const [returning] = useState(() => {
    if (!appId) return false;
    try {
      const seen = localStorage.getItem(SEEN_KEY(appId)) === '1';
      localStorage.setItem(SEEN_KEY(appId), '1');
      return seen;
    } catch { return false; }
  });
  return returning;
}

const dateText = (iso: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
};

interface Todo { key: string; icon: string; title: string; detail: string; action: string; onClick: () => void; optional?: boolean }

/**
 * Dashboard (AM-8): the customer's own page after applying, not a wizard step. It links each
 * outstanding item, and explains when the estimate has changed since they chose a lender.
 */
export function DashboardScreen() {
  const { assessment, state, goTo } = useApp();
  const sync = useLumioSync();
  const v = useVerification();
  const returning = useReturningVisit(sync.applicationId);
  const chosen = assessment?.cards?.find(c => c.id === state.selectedLender) ?? null;
  const loan = assessment?.profile.loan;
  const submitted = sync.submitted || sync.applicationStatus === 'submitted';
  const firstName = state.firstName?.trim();

  const openDoc = (id: string) => { focusDocument(id); goTo(screenIndex('documentsupload')); };

  // ── What's left to do (linked) ──
  const todos: Todo[] = [
    ...(v.states.account === 'todo' ? [{ key: 'account', icon: 'ShieldCheck', title: 'Verify your email and mobile', detail: 'We need this before we can send you updates.', action: 'Verify', onClick: () => goTo(screenIndex('signup')) }] : []),
    ...v.progress.outstanding.map(d => ({ key: d.id, icon: d.icon, title: d.title, detail: d.subtitle, action: 'Upload', onClick: () => openDoc(d.id) })),
    ...(v.states.bank === 'optional' ? [{ key: 'bank', icon: 'Landmark', title: 'Connect your bank', detail: 'Optional. Lenders may otherwise ask for bank statements.', action: 'Connect', onClick: () => goTo(screenIndex('connectbanks')), optional: true }] : []),
  ];
  const required = todos.filter(t => !t.optional).length;

  // ── Has the estimate changed since they chose a lender? ──
  const offer = sync.submittedOffer;
  const change = useMemo(() => {
    if (!offer || !assessment) return null;
    if (!chosen) return { kind: 'gone' as const };
    const weeklyDiff = Math.round(chosen.weekly) - Math.round(offer.weekly);
    if (weeklyDiff === 0 && chosen.rate === offer.rate) return null;
    return { kind: 'changed' as const, weeklyDiff };
  }, [offer, assessment, chosen]);
  const reasons = [
    ...(v.income === 'verified' || v.income === 'variance' || v.income === 'mismatch' ? ['the income on your payslips'] : []),
    ...(v.bank?.status === 'connected' ? ['your bank transactions'] : []),
    ...(v.progress.done ? ['the documents you uploaded'] : []),
  ];
  const because = reasons.length ? `We now use ${reasons.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'We’ve updated it with the details we’ve checked.';

  const status = !sync.applicationId ? { label: 'Not saved yet', variant: 'yellow' }
    : !submitted ? { label: 'Not sent yet', variant: 'yellow' }
    : required > 0 ? { label: 'Waiting for you', variant: 'yellow' }
    : { label: 'With our credit team', variant: 'green' };
  const sentOn = submitted ? dateText(sync.submittedAt) : null;

  // Snapshot: only figures the API's estimate (or the customer's own answers) actually has.
  const svc = assessment?.serviceability;
  const assets = assetTotals({ assets: state.assets, assetsData: state.assetsData });
  const snapshot = [
    { key: 'Yearly income before tax', val: assessment?.income.assessedAnnual },
    { key: 'Total assets you entered', val: assets.types ? assets.total : null },
    { key: 'Living expenses used in your estimate', val: svc?.livingUsed, suffix: ' a month' },
    { key: 'Estimated left over each month', val: svc?.surplus },
  ].filter((r): r is typeof r & { val: number } => typeof r.val === 'number' && Number.isFinite(r.val));
  const docs = allDocs(v.groups).filter(d => d.required);

  return (
    <div className="screen-enter dash">
      <header className="dash-head">
        <div className="dash-head-text">
          <div className="screen-eyebrow">{returning ? `Welcome back${firstName ? `, ${firstName}` : ''}` : 'Your dashboard'}</div>
          <h1 className="screen-title">Your <span>application</span></h1>
          <p className="dash-sub">
            {loan ? `${loan.productLabel} · ${aud(loan.amount)}` : 'Your loan application'}
            {sync.applicationId ? ` · Reference ${sync.applicationId}` : ''}
          </p>
        </div>
        <div className="dash-brand">
          <BrandLogo size="sm" />
          <span className="dash-brand-tag">{BRAND.tagline}</span>
        </div>
      </header>

      <section className="dash-hero card" aria-labelledby="dash-lender">
        <div className="dash-hero-top">
          <div className="dash-hero-main">
            <div className="dash-label">Your chosen lender</div>
            <h2 id="dash-lender" className="dash-lender">{chosen?.displayName ?? offer?.displayName ?? 'No lender chosen yet'}</h2>
            {chosen && (
              <div className="dash-repay">
                <span className="dash-repay-fig"><sup>$</sup>{Math.round(chosen.weekly).toLocaleString('en-AU')}</span>
                <span className="dash-repay-unit">a week*</span>
                <span className="dash-repay-month">{aud(chosen.monthly)} a month*{chosen.termLabel ? ` · Term ${chosen.termLabel}` : ''}</span>
                <span className="dash-repay-rates">Interest rate {chosen.rate} p.a. · comparison rate {chosen.comp} p.a.*</span>
                <LowestRateNote note={chosen.lowestNote} aboveLowest={chosen.aboveLowest} className="dash-repay-low" />
              </div>
            )}
            {chosen && <MarketLowWhy low={assessment?.marketLow} className="dash-mlow" />}
          </div>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        {change && offer && (
          <div className="dash-change" role="note">
            <Info size={16} aria-hidden="true" />
            <p>
              {change.kind === 'gone'
                ? `${offer.displayName} is no longer one of your matches based on the details we’ve checked. ${because} Our credit team will contact you about your options.`
                : `Your estimate has changed since you chose ${offer.displayName}: it was ${aud(offer.weekly)} a week at ${offer.rate} p.a. and is now ${aud(chosen?.weekly ?? 0)} a week at ${chosen?.rate} p.a. ${because}`}
            </p>
          </div>
        )}
        <p className="dash-fine">*Estimates only, not offers. The lender confirms the final rate and repayments.</p>
      </section>

      <div className="dash-grid">
        <section className="dash-card card" aria-labelledby="dash-todo">
          <h2 id="dash-todo" className="dash-card-title">
            {required ? `${required} ${required === 1 ? 'thing' : 'things'} to do` : 'Nothing you need to do right now'}
          </h2>
          {todos.length === 0 && <p className="dash-muted">We’ll contact you if our credit team needs anything else.</p>}
          <ul className="dash-todos">
            {todos.map(t => (
              <li key={t.key} className="dash-todo" data-todo={t.key}>
                <span className="dash-todo-icon" aria-hidden="true"><Icon name={t.icon} size={16} /></span>
                <span className="dash-todo-body">
                  <span className="dash-todo-title">{t.title}{t.optional && <span className="dash-optional"> · Optional</span>}</span>
                  <span className="dash-todo-detail">{t.detail}</span>
                </span>
                <Button variant="secondary" size="sm" iconRight={ArrowRight} onClick={t.onClick} aria-label={`${t.action}: ${t.title}`}>{t.action}</Button>
              </li>
            ))}
          </ul>
        </section>

        {/* Anika's step by step guide: where the application is up to and what happens next. */}
        <section className="dash-card card dash-guide">
          <ApplicationGuide compact />
          {sentOn && <p className="dash-fine">Sent to our credit team on {sentOn}.</p>}
        </section>

        <section className="dash-card card" aria-labelledby="dash-docs">
          <h2 id="dash-docs" className="dash-card-title">Documents</h2>
          {docs.length === 0 && <p className="dash-muted">No documents needed yet.</p>}
          <ul className="dash-docs">
            {docs.map(d => {
              const s = DOC_STATUS[d.status];
              return (
                <li key={d.id} className="dash-doc">
                  <Icon name={d.icon} size={16} className="dash-doc-icon" />
                  <span className="dash-doc-name">{d.title}</span>
                  {d.status === 'not_started'
                    ? <Button variant="link" size="sm" onClick={() => openDoc(d.id)} aria-label={`Upload ${d.title}`}>Upload</Button>
                    : <span className={cn('dash-doc-state', s.cls)}>{s.label}</span>}
                </li>
              );
            })}
            <li className="dash-doc">
              <Icon name="Landmark" size={16} className="dash-doc-icon" />
              <span className="dash-doc-name">Bank transactions</span>
              <span className={cn('dash-doc-state', v.states.bank === 'done' ? 'done' : '')}>
                {v.bank?.status === 'connected' ? 'Connected' : v.statements ? 'Statements uploaded' : v.bank === undefined ? 'Checking…' : 'Not connected'}
              </span>
            </li>
          </ul>
        </section>

        <section className="dash-card card" aria-labelledby="dash-fin">
          <h2 id="dash-fin" className="dash-card-title">Your finances at a glance</h2>
          {snapshot.length === 0 && svc?.dsr == null ? (
            <p className="dash-muted">Your estimate isn’t available yet.</p>
          ) : (
            <dl className="dash-fin">
              {snapshot.map(row => (
                <div key={row.key} className="dash-fin-row"><dt>{row.key}</dt><dd>{aud(row.val)}{row.suffix ?? ''}</dd></div>
              ))}
              {svc?.dsr != null && <div className="dash-fin-row"><dt>Income going to debt repayments</dt><dd>{Math.round(svc.dsr)}%</dd></div>}
            </dl>
          )}
          <p className="dash-fine">Estimates only, based on what you’ve told us and what we’ve checked.</p>
        </section>
      </div>
    </div>
  );
}
