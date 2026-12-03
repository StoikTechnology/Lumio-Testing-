/**
 * Private portal for a director / joint applicant — API mode.
 * Link (email) + verification code (SMS) → the person completes their own profile and uploads their
 * own documents; every screen is saved to the Lumio API with their portal session. The main
 * applicant only ever sees a status.
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/common/Button';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { Card, CardTitle } from '../components/common/Card';
import { FormField } from '../components/forms/FormField';
import { Lock, ShieldCheck, KeyRound, AlertTriangle, Loader2, CheckCircle2, Upload, FileCheck2, RefreshCw, Cloud, CloudOff } from 'lucide-react';
import { AppProvider, useApp } from '../context/AppContext';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { FormValidationLayer } from '../components/forms/FormValidationLayer';
import { SCREEN_REGISTRY } from '../screens/registry';
import { SCREENS, screenIndex } from '../constants/screens';
import { IS_DEMO } from '../constants/env';
import { portal } from '../integrations/lumio/client';
import type { ApiError } from '../integrations/lumio/client';
import type { DocumentView, PortalContext, PortalPreview } from '../integrations/lumio/types';
import type { ChangeEvent, FormEvent } from 'react';
import type { JourneyState } from '../types/journey';
import type { JourneyPersist } from '../types/app';
import { BrandLogo } from '../components/brand/BrandLogo';
import { BrandFooter } from '../components/brand/BrandFooter';
import { cn } from '../utils/cn';
import { splitFullName } from '../utils/format';
import './DirectorPortal.css';

const memory = new Map<string, JourneyState>();
const FIRST_SCREEN = screenIndex('profile');
const ACCEPT = 'application/pdf,image/jpeg,image/png,image/heic';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** The documents we ask a director or joint applicant for (PO-4). */
interface PartyDoc { kind: string; title: string; why: string }
function partyDocs(st: Pick<JourneyState, 'incomeTypes'> | null): PartyDoc[] {
  const docs: PartyDoc[] = [
    { kind: 'driver_front', title: 'Driver licence (front)', why: 'A clear photo, so the lender can confirm who you are.' },
    { kind: 'driver_back', title: 'Driver licence (back)', why: 'The back of your licence shows your current address.' },
  ];
  if ((st?.incomeTypes || []).includes('wage')) docs.push({ kind: 'payslip', title: 'Your 2 most recent payslips', why: 'Lenders use them to confirm your income.' });
  return docs;
}

function Brand() {
  return (
    <div className="dp-brand">
      <BrandLogo size="sm" />
    </div>
  );
}

/** Their own uploads: one row per document, each a real file input behind a button. */
function PartyDocuments({ token, docs }: { token: string; docs: PartyDoc[] }) {
  const [have, setHave] = useState<DocumentView[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Record<string, string>>({});
  useEffect(() => { portal.documents(token).then(setHave).catch(() => setHave([])); }, [token]);
  const upload = async (kind: string, e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setBusy(kind); setError(x => ({ ...x, [kind]: '' }));
    try {
      for (const f of files) {
        const d = await portal.upload(token, f, kind);
        setHave(list => [...list, d]);
      }
    } catch (err) {
      setError(x => ({ ...x, [kind]: (err as Error).message || "We couldn't upload that file. Try again." }));
    } finally { setBusy(null); }
  };
  return (
    <ul className="dp-docs">
      {docs.map(d => {
        const mine = have.filter(x => x.kind === d.kind);
        const id = `dp-doc-${d.kind}`;
        return (
          <li key={d.kind} className={cn('dp-doc', mine.length > 0 && 'done')}>
            <span className="dp-doc-ico" aria-hidden="true">{mine.length ? <FileCheck2 size={18} /> : <Upload size={18} />}</span>
            <div className="dp-doc-text">
              <strong>{d.title}</strong>
              <span>{mine.length ? `Uploaded: ${mine.map(x => x.fileName || 'file').join(', ')}` : d.why}</span>
              {error[d.kind] && <span className="dp-err" role="alert"><AlertTriangle size={13} aria-hidden="true" /> {error[d.kind]}</span>}
            </div>
            <label htmlFor={id} className={cn('btn', 'btn-sm', 'btn-secondary', 'dp-doc-btn')} aria-busy={busy === d.kind || undefined}>
              {busy === d.kind ? <Loader2 size={14} className="btn-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
              <span className="btn-label">{mine.length ? 'Add another' : 'Upload'}</span>
            </label>
            <input id={id} type="file" className="sr-only" accept={ACCEPT} multiple={d.kind === 'payslip'} onChange={e => upload(d.kind, e)} aria-label={`Upload ${d.title}`} />
          </li>
        );
      })}
    </ul>
  );
}

/** The finished state: a proper page with what happens next and their documents (PO-2, PO-4). */
function DonePage({ ctx, token, st }: { ctx: PortalContext; token: string; st: Pick<JourneyState, 'incomeTypes'> | null }) {
  const joint = ctx.kind === 'joint';
  return (
    <div className="dp-done-page screen-enter">
      <ScreenHeader
        eyebrow="Profile finished"
        title="Thank you,"
        titleGradient="you're all done"
        sub={<span className="sh-sub-row"><CheckCircle2 size={13} className="dp-ok-ico" /><span>We've sent your answers privately to the Lumio Finance credit team. {joint ? 'The main applicant' : 'The main applicant and other directors'} can only see that you've finished.</span></span>}
      />
      <Card>
        <CardTitle icon="Upload">Upload your documents</CardTitle>
        <p className="dp-card-lead">The lender needs these to check your identity{st?.incomeTypes?.includes('wage') ? ' and income' : ''}. Upload them now, or come back to this link later.</p>
        <PartyDocuments token={token} docs={partyDocs(st)} />
      </Card>
      <Card>
        <CardTitle icon="ListChecks">What happens next</CardTitle>
        <ol className="dp-next">
          <li>Our credit team checks your answers and documents with {joint ? "the main applicant's" : "the business's"} application.</li>
          <li>We'll only do a credit check with the consent you gave on the last step.</li>
          <li>We'll contact you if the lender needs anything else{joint ? '' : ', such as guarantee documents'}.</li>
        </ol>
        <p className="dp-small">You can close this page when you've uploaded your documents.</p>
      </Card>
    </div>
  );
}

function SaveBadge({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null;
  const [Ico, text] = status === 'saving' ? [Loader2, 'Saving…'] : status === 'saved' ? [Cloud, 'Saved'] : [CloudOff, "Couldn't save"];
  return <span className={cn('dp-save', `dp-save--${status}`)} role="status"><Ico size={13} aria-hidden="true" className={status === 'saving' ? 'btn-spin' : undefined} /> {text}</span>;
}

function Shell({ ctx, token, save, saveError, onRetry }: { ctx: PortalContext; token: string; save: SaveStatus; saveError: string | null; onRetry: () => void }) {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  const registry: Partial<Record<string, (typeof SCREEN_REGISTRY)[keyof typeof SCREEN_REGISTRY]>> = SCREEN_REGISTRY;
  const Current = registry[SCREENS[state.currentScreen]?.id] ?? SCREEN_REGISTRY.profile;
  const whose = ctx.kind === 'joint' ? 'a joint loan application' : `the loan application for ${ctx.businessName || 'the business'}`;
  const done = (state.flowComplete && !saveError) || ctx.status === 'completed';
  // Step 1 has nowhere to go back to (PO-2): the floating bar's Back is hidden there.
  const first = !done && state.currentScreen === FIRST_SCREEN;
  useEffect(() => {
    document.body.toggleAttribute('data-portal-first', first);
    return () => document.body.removeAttribute('data-portal-first');
  }, [first]);
  return (
    <div className="app dp-app">
      <Sidebar open={open} onClose={useCallback(() => setOpen(false), [])} />
      <div className="main-content">
        <TopBar onMenuClick={useCallback(() => setOpen(true), [])} />
        <div className="dp-banner">
          <Lock size={14} aria-hidden="true" />
          <span><strong>Your private profile{ctx.name ? `, ${ctx.name}` : ''}</strong> · for {whose}. Only you and the Lumio Finance credit team can see your answers.</span>
          <SaveBadge status={save} />
        </div>
        {saveError && <div className="dp-err dp-save-err" role="alert"><AlertTriangle size={13} aria-hidden="true" /> {saveError} <Button size="sm" variant="secondary" icon={RefreshCw} className="dp-retry" onClick={onRetry}>Try again</Button></div>}
        <div className="screen-area">
          {done ? (
            <DonePage ctx={ctx} token={token} st={state} />
          ) : (
            <FormValidationLayer>
              <Suspense fallback={<div className="dp-loading">Loading…</div>}>
                <Current key={state.currentScreen} />
              </Suspense>
            </FormValidationLayer>
          )}
        </div>
        <BrandFooter />
      </div>
    </div>
  );
}

function CodeGate({ token, preview, onVerified }: { token: string; preview: PortalPreview; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resend, setResend] = useState<{ busy: boolean; note: string; bad: boolean }>({ busy: false, note: '', bad: false });
  const [notYou, setNotYou] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Never a disabled button (DS-10): say what's missing instead.
    if (code.length !== 6) { setError('Enter the 6 digit code we texted you.'); input.current?.focus(); return; }
    setBusy(true); setError('');
    try { await portal.verify(token, code); onVerified(); } catch (err) { setError((err as Error).message); input.current?.focus(); } finally { setBusy(false); }
  };
  const newCode = async () => {
    setResend({ busy: true, note: '', bad: false });
    try {
      const r = await portal.newCode(token);
      const demo = IS_DEMO && r.devCode ? ` Demo only: the code is ${r.devCode}.` : '';
      setResend({ busy: false, note: `We've texted a new code to ${r.mobileHint || 'your mobile'}. Your old code no longer works.${demo}`, bad: false });
      setCode(''); setError(''); input.current?.focus();
    } catch (err) {
      setResend({ busy: false, note: (err as Error).message, bad: true });
    }
  };
  const joint = preview.kind === 'joint';
  const name = preview.firstName || '';
  const errId = error ? 'dp-code-err' : undefined;
  return (
    <main className="dp-gate">
      <form className="dp-gate-card" onSubmit={submit} noValidate>
        <Brand />
        <div className="dp-gate-icon" aria-hidden="true"><KeyRound size={22} /></div>
        <h1>Hi{name ? ` ${name}` : ''}, let's keep this private</h1>
        {joint
          ? <p>You've been asked to join a loan application as a joint applicant. In a joint application, you both borrow the money and each of you is responsible for repaying the whole loan. You'll fill in your own details here, privately.</p>
          : <p>You've been asked to fill in your personal profile for a loan application for <strong>{preview.businessName || 'a business'}</strong>.</p>}
        <FormField label={<>Enter the 6 digit code we texted to <span className="dp-nowrap">{preview.mobileHint || 'your mobile'}</span></>} htmlFor="dp-code" error={error} style={{ marginBottom: 0 }}>
          <input ref={input} className="inp dp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code}
            onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }} aria-invalid={!!error} aria-describedby={errId} autoFocus />
        </FormField>
        {preview.attemptsLeft < 5 && !error && <p className="dp-small">You have {preview.attemptsLeft} {preview.attemptsLeft === 1 ? 'try' : 'tries'} left with this link.</p>}
        <Button type="submit" size="lg" block className="dp-btn" loading={busy}>Verify and continue</Button>
        <div className="dp-gate-links">
          <Button variant="link" size="sm" icon={RefreshCw} loading={resend.busy} onClick={newCode}>Send me a new code</Button>
          <Button variant="link" size="sm" aria-expanded={notYou} aria-controls="dp-not-you" onClick={() => setNotYou(v => !v)}>Not {name || 'you'}?</Button>
        </div>
        {resend.note && <p className={resend.bad ? 'dp-err' : 'dp-note'} role={resend.bad ? 'alert' : 'status'}>{resend.note}</p>}
        {notYou && (
          <div id="dp-not-you" className="dp-not-you">
            <p>This link was sent to {name || 'someone else'}. If that's not you, don't enter a code. Close this page and delete the message. Nothing has been shared with you, and the link stops working after 7 days.</p>
          </div>
        )}
        <ul className="dp-points">
          <li><ShieldCheck size={13} aria-hidden="true" /> Your answers are never shown to {joint ? 'the main applicant' : 'the main applicant or other directors'}</li>
          <li><ShieldCheck size={13} aria-hidden="true" /> We won't do a credit check until you give your consent at the end</li>
          <li><ShieldCheck size={13} aria-hidden="true" /> Takes about 10 minutes. You can come back to this link later.</li>
        </ul>
      </form>
    </main>
  );
}

function Invalid({ message }: { message?: string | null }) {
  return (
    <main className="dp-gate"><div className="dp-gate-card">
      <Brand />
      <div className="dp-gate-icon bad" aria-hidden="true"><AlertTriangle size={22} /></div>
      <h1>This link isn't available</h1>
      <p>{message || 'It may have been replaced by a newer link, or the application may have closed. Ask the main applicant to send you a new link.'}</p>
    </div></main>
  );
}

type Phase = 'loading' | 'gate' | 'ready' | 'invalid';

export function ApiPartyPortal({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [preview, setPreview] = useState<PortalPreview | null>(null);
  const [ctx, setCtx] = useState<PortalContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveStatus>('idle');
  const [version, setVersion] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const c = await portal.load(token);
      setCtx(c); setVersion(c.stateVersion); setPhase('ready');
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'code_required' || err.code === 'session_expired') { portal.forget(token); setPhase('gate'); }
      else { setError(err.message); setPhase('invalid'); }
    }
  }, [token]);

  useEffect(() => {
    portal.preview(token)
      .then(p => { setPreview(p); if (portal.hasSession(token)) load(); else setPhase('gate'); })
      .catch((e: Error) => { setError(e.message); setPhase('invalid'); });
  }, [token, load]);

  const last = useRef<[string | undefined, JourneyState] | null>(null);
  const onScreenComplete = useCallback((screenId: string | undefined, st: JourneyState) => {
    last.current = [screenId, st];
    setSave('saving');
    portal.save(token, screenId, st, version)
      .then(r => { setVersion(r.stateVersion); setSaveError(null); setSave('saved'); })
      .catch((e: ApiError) => {
        setSave('error');
        setSaveError(e.code === 'incomplete' ? 'Some answers need checking before we can save them.' : `We couldn't save your answers yet. ${e.message}`);
      });
  }, [token, version]);

  const persist = useMemo((): JourneyPersist => ({ isolated: true, load: () => memory.get(token) ?? null, save: (s) => memory.set(token, s) }), [token]);

  if (phase === 'loading') return <main className="dp-gate"><div className="dp-gate-card dp-gate-loading"><Brand /><Loader2 className="btn-spin" aria-hidden="true" /> Checking your link…</div></main>;
  if (phase === 'invalid') return <Invalid message={error} />;
  // phase 'gate' is only reached after the preview loaded; 'ready' only after the context loaded.
  if (phase === 'gate') return <CodeGate token={token} preview={preview!} onVerified={load} />;
  const c = ctx!;

  // The invite's full name as first / middle / last; they check it on Your profile.
  const name = splitFullName(c.name);
  const initial: Partial<JourneyState> = {
    flowOverride: 'director', loanUse: 'personal', loanType: 'personal',
    currentScreen: FIRST_SCREEN, completedScreens: [],
    firstName: name.firstName, middleName: name.middleName, lastName: name.lastName,
    // The invite's contact details (PO-1). Their relationship is theirs to choose.
    email: c.email || '', mobile: c.mobile || '',
    directorEntity: c.businessName, portalKind: c.kind, consoleOpen: false,
    // Saved answers come back in wire format (dates as 'YYYY-MM-DD' strings, which DateLike allows).
    ...((c.state || {}) as Partial<JourneyState>),
  };
  return (
    <AppProvider initial={initial} persist={persist} onScreenComplete={onScreenComplete}>
      <Shell ctx={c} token={token} save={save} saveError={saveError} onRetry={() => last.current && onScreenComplete(...last.current)} />
    </AppProvider>
  );
}
