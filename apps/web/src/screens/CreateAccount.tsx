import { useEffect, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CheckCircle2, Mail, Smartphone, ShieldCheck, Lock, AlertCircle, Info } from 'lucide-react';
import { Button, BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { useGuardedContinue } from '../components/common/useGuardedContinue';
import { Card } from '../components/common/Card';
import { FormField } from '../components/forms/FormField';
import { PhoneInput } from '../components/forms/PhoneInput';
import { formatMobile, mobileError } from '../components/forms/phone';
import { IS_DEMO } from '../constants/env';
import { getStep } from '../constants/screens';
import { useApp } from '../context/AppContext';
import { accountStatus, sendAccountCodes, verifyAccountCodes } from '../integrations/lumio/client';
import type { ApiError } from '../integrations/lumio/client';
import type { AccountChannel, AccountStatus } from '../integrations/lumio/types';
import type { MissingItem } from '../validations/screenRequirements';
import { cn } from '../utils/cn';
import { BRAND } from '../constants/brand';
import { BrandLogo } from '../components/brand/BrandLogo';
import './CreateAccount.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const emailError = (v: string): string | null =>
  !v.trim() ? 'Enter your email address.' : EMAIL_RE.test(v.trim()) ? null : 'Enter an email address like name@example.com.';

const EMPTY = (): string[] => Array(6).fill('');
type Stage = 'loading' | 'details' | 'codes' | 'done';

// ── Six digit code entry ───────────────────────────────────────────────────
interface CodeInputProps {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  label: string;
  sentTo: string;
  icon: LucideIcon;
  resendIn: number;
  resending: boolean;
  onResend: () => void;
  invalid: boolean;
}

function CodeInput({ id, value, onChange, label, sentTo, icon: Icon, resendIn, resending, onResend, invalid }: CodeInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (i: number, digit: string) => { const next = [...value]; next[i] = digit; onChange(next); };

  const handleChange = (i: number, v: string) => {
    const digits = v.replace(/\D/g, '');
    if (digits.length > 1) { fill(digits); return; }   // autofill of the whole code into one box
    set(i, digits);
    if (digits && i < 5) refs.current[i + 1]?.focus();
  };
  const fill = (digits: string) => {
    const next = EMPTY();
    for (let j = 0; j < Math.min(6, digits.length); j++) next[j] = digits[j];
    onChange(next);
    refs.current[Math.min(digits.length, 5)]?.focus();
  };
  const handleKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[i] && i > 0) { set(i - 1, ''); refs.current[i - 1]?.focus(); }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
  };
  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    e.preventDefault();
    fill(digits);
  };

  return (
    <fieldset className="ca-code" id={id}>
      <legend className="ca-code-legend">
        <span className="ca-code-icon" aria-hidden="true"><Icon size={14} /></span>
        <span>
          <span className="ca-code-label">{label}</span>
          <span className="ca-code-dest">{sentTo}</span>
        </span>
      </legend>
      <div className={cn('ca-code-boxes', invalid && 'ca-code-boxes--invalid')} onPaste={handlePaste}>
        {value.map((d, i) => (
          <input
            key={i}
            ref={el => { refs.current[i] = el; }}
            className="ca-code-box"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={i === 0 ? 6 : 1}
            value={d}
            onChange={e => handleChange(i, e.target.value)}
            onKeyDown={e => handleKeyDown(i, e)}
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`${label}, digit ${i + 1} of 6`}
            aria-invalid={invalid || undefined}
            data-skip-validation="true"
          />
        ))}
      </div>
      <Button variant="link" size="sm" className="ca-resend" onClick={onResend} disabled={resendIn > 0} loading={resending}>
        {resendIn > 0 ? `Send a new code in ${resendIn} seconds` : 'Send a new code'}
      </Button>
    </fieldset>
  );
}

// ── Main export ────────────────────────────────────────────────────────────
/**
 * Create account (AM-1, AM-10): the customer confirms their email and mobile (pre filled from Your
 * profile), the API sends a six digit code to each (POST …/account/codes), and both are checked by the
 * API (POST …/account/verify). The global Continue bar drives each step.
 */
export function CreateAccount() {
  const { state, next, prev, updateState } = useApp();
  const [stage, setStage] = useState<Stage>('loading');
  const [email, setEmail] = useState(state.email || '');
  const [mobile, setMobile] = useState(state.mobile || '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorChannels, setErrorChannels] = useState<AccountChannel[]>([]);
  const [emailCode, setEmailCode] = useState<string[]>(EMPTY);
  const [mobileCode, setMobileCode] = useState<string[]>(EMPTY);
  const [resendAt, setResendAt] = useState<Record<AccountChannel, number>>({ email: 0, mobile: 0 });
  const [resending, setResending] = useState<AccountChannel | null>(null);
  const [demoCodes, setDemoCodes] = useState<Partial<Record<AccountChannel, string>>>({});
  const [verified, setVerified] = useState<AccountStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Already verified (back from a later step): show it, don't ask again.
  useEffect(() => {
    let live = true;
    accountStatus()
      .then(s => { if (!live) return; if (s?.verified) { setVerified(s); setStage('done'); } else setStage('details'); })
      .catch(() => { if (live) setStage('details'); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (stage !== 'codes') return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage]);
  const resendIn = (c: AccountChannel) => Math.max(0, Math.ceil((resendAt[c] - now) / 1000));

  const eErr = emailError(email);
  const mErr = mobileError(mobile);

  const send = async (channels: AccountChannel[]) => {
    setError(null); setErrorChannels([]);
    const r = await sendAccountCodes(state, email.trim(), mobile, channels);
    const at = Date.now();
    setNow(at);
    setResendAt(prev => {
      const out = { ...prev };
      for (const s of r.sent) out[s.channel as AccountChannel] = at + s.resendInSeconds * 1000;
      return out;
    });
    if (IS_DEMO && r.devCodes) setDemoCodes(prev => ({ ...prev, ...(r.devCodes?.email ? { email: r.devCodes.email } : {}), ...(r.devCodes?.mobile ? { mobile: r.devCodes.mobile } : {}) }));
  };

  const sendCodes = async () => {
    setBusy(true);
    try {
      await send(['email', 'mobile']);
      updateState({ email: email.trim(), mobile });
      setEmailCode(EMPTY()); setMobileCode(EMPTY());
      setStage('codes');
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  const resend = async (c: AccountChannel) => {
    setResending(c);
    try {
      await send([c]);
      if (c === 'email') setEmailCode(EMPTY()); else setMobileCode(EMPTY());
    } catch (e) { setError((e as Error).message); } finally { setResending(null); }
  };

  const verify = async () => {
    setBusy(true); setError(null); setErrorChannels([]);
    try {
      const s = await verifyAccountCodes(emailCode.join(''), mobileCode.join(''));
      setVerified(s);
      setStage('done');
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      const d = err.details as { channels?: AccountChannel[] } | undefined;
      setErrorChannels(d?.channels ?? []);
      if (d?.channels?.includes('email')) setEmailCode(EMPTY());
      if (d?.channels?.includes('mobile')) setMobileCode(EMPTY());
    } finally { setBusy(false); }
  };

  // What the Continue bar needs at each step (never disabled: DS-10).
  const missing: MissingItem[] =
    stage === 'details' ? [
      ...(eErr ? [{ label: eErr.replace(/\.$/, ''), target: '#ca-email' }] : []),
      ...(mErr ? [{ label: 'Enter a mobile number starting with 04', target: '#ca-mobile' }] : []),
    ]
    : stage === 'codes' ? [
      ...(emailCode.join('').length < 6 ? [{ label: 'Enter the 6 digit code we emailed you', target: '#ca-email-code input' }] : []),
      ...(mobileCode.join('').length < 6 ? [{ label: 'Enter the 6 digit code we sent to your mobile', target: '#ca-mobile-code input' }] : []),
    ]
    : [];
  const action = stage === 'details' ? sendCodes : stage === 'codes' ? verify : stage === 'done' ? next : () => undefined;
  const guard = useGuardedContinue(missing, () => { setTouched(true); void action(); });
  const primaryLabel = stage === 'details' ? 'Send codes' : stage === 'codes' ? 'Verify' : 'Continue →';
  const onPrimary = () => { setTouched(true); guard.onContinue(); };

  const displayMobile = formatMobile(mobile);

  return (
    <div className="screen-enter ca-screen">
      <ScreenHeader
        eyebrow={`Step ${getStep('signup')} · Create account`}
        title="Create your"
        titleGradient="account"
        sub={
          <>
            <span className="sh-sub-row"><ShieldCheck size={13} className="sh-ico" /><span>We check your email and mobile with a code, so only you can see your application.</span></span>
            <span className="sh-sub-row"><Lock size={13} className="sh-ico" /><span>Your account lets you upload documents and see where your application is up to.</span></span>
          </>
        }
      />

      <Card className="ca-card">
        <div className="ca-brand">
          <BrandLogo size="sm" />
          <p className="ca-brand-line">{BRAND.line}</p>
        </div>
        {stage === 'loading' && <p className="ca-muted" role="status">Checking your account…</p>}

        {stage === 'details' && (
          <>
            <h2 className="ca-card-title">Confirm your email and mobile</h2>
            <p className="ca-muted">We’ve filled these in from your profile. We’ll send a 6 digit code to each.</p>
            <FormField label="Email address" htmlFor="ca-email" required error={touched && eErr ? eErr : undefined}>
              <input
                id="ca-email" className="inp" type="email" placeholder="name@example.com" autoComplete="email"
                value={email} onChange={e => setEmail(e.target.value)} onBlur={() => setTouched(true)}
                aria-invalid={touched && eErr ? true : undefined} data-skip-validation="true"
              />
            </FormField>
            <FormField label="Mobile number" htmlFor="ca-mobile" required>
              <PhoneInput id="ca-mobile" value={mobile} onChange={setMobile} />
            </FormField>
          </>
        )}

        {stage === 'codes' && (
          <>
            <h2 className="ca-card-title">Enter your codes</h2>
            <p className="ca-muted">
              We sent a code to {email.trim()} and another to {displayMobile}. They expire in 10 minutes.
            </p>
            <Button variant="link" size="sm" className="ca-change" onClick={() => { setStage('details'); setError(null); }}>Change details</Button>
            {IS_DEMO && (demoCodes.email || demoCodes.mobile) && (
              <div className="ca-demo" role="note">
                <Info size={14} aria-hidden="true" />
                <span>Demo only: no email or SMS is sent. Your email code is <strong>{demoCodes.email}</strong> and your mobile code is <strong>{demoCodes.mobile}</strong>.</span>
              </div>
            )}
            <div className="ca-codes">
              <CodeInput
                id="ca-email-code" label="Email code" sentTo={`Sent to ${email.trim()}`} icon={Mail}
                value={emailCode} onChange={setEmailCode} resendIn={resendIn('email')} resending={resending === 'email'}
                onResend={() => void resend('email')} invalid={errorChannels.includes('email')}
              />
              <CodeInput
                id="ca-mobile-code" label="Mobile code" sentTo={`Sent to ${displayMobile}`} icon={Smartphone}
                value={mobileCode} onChange={setMobileCode} resendIn={resendIn('mobile')} resending={resending === 'mobile'}
                onResend={() => void resend('mobile')} invalid={errorChannels.includes('mobile')}
              />
            </div>
          </>
        )}

        {stage === 'done' && (
          <div className="ca-done">
            <CheckCircle2 size={28} className="ca-done-icon" aria-hidden="true" />
            <div>
              <h2 className="ca-card-title">Your email and mobile are verified</h2>
              <p className="ca-muted">
                {verified?.email && verified.mobile ? `${verified.email} and ${verified.mobile} are confirmed. ` : ''}
                Next, upload your documents.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="ca-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>
        )}
      </Card>

      <p className="ca-legal">
        We use your email and mobile to send codes and updates about your application. We encrypt your information
        and only use it to manage your application.
      </p>

      <BtnRow missing={guard.missing} blockedAt={guard.blockedAt}>
        <BtnGhost onClick={stage === 'codes' ? () => { setStage('details'); setError(null); } : prev}>← Back</BtnGhost>
        <BtnPrimary onClick={onPrimary} loading={busy} className="ca-next">{primaryLabel}</BtnPrimary>
      </BtnRow>
    </div>
  );
}
