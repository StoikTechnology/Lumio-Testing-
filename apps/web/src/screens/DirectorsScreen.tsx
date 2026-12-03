import { IS_DEMO } from '../constants/env';
import { PhoneInput } from '../components/forms/PhoneInput';
import { isAuMobile } from '../validations/screenRequirements';
import { FormField } from '../components/forms/FormField';
import { Button } from '../components/common/Button';
import { useEffect, useState } from 'react';
import { Users, Search, Send, Copy, Check, Trash2, Plus, Lock, ExternalLink, RefreshCw, AlertTriangle, ShieldCheck, Eye } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { ToggleSwitch } from '../components/forms/ToggleSwitch';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { getStep } from '../constants/screens';
import { lookupDirectors, formatAcn, isValidAcn, LOOKUP_MODE } from '../services/abnLookup';
import { inviteParty } from '../integrations/lumio/client';
import { useLumioSync } from '../integrations/lumio/useLumioSync';
import { maskEmail, maskMobile, STATUS_META } from '../services/directorInvites';
import type { StatusMeta } from '../services/directorInvites';
import { num, splitFullName } from '../utils/format';
import { cn } from '../utils/cn';
import type { Director, JourneyPatch } from '../types/journey';
import './BusinessScreen.css';
import './DirectorsScreen.css';

/** What the applicant sees of each person's private profile (status only). */
interface PartyStatus {
  status: string;
  progress?: number;
  completedAt?: string;
}

const ROLES = ['Director', 'Secretary', 'Shareholder', 'Proprietor', 'Partner', 'Trustee director'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Demo helpers ("Open their page", their verification code) only in demo builds (DS-5).
const PROTOTYPE = IS_DEMO;
/** Where officeholder details came from, in words a customer recognises (the sample register only in demo builds). */
const sourceLabel = (source: string | undefined): string | null =>
  source === 'ASIC extract' ? 'ASIC company register' : IS_DEMO && source ? (source === 'Demo register' ? 'demo register' : source) : null;

const newPerson = (p: Partial<Director> = {}): Director => ({
  id: `d${Date.now()}${Math.round(Math.random() * 1e4)}`,
  name: '', role: 'Director', shareholding: null, appointed: '', email: '', mobile: '',
  guarantor: true, isApplicant: false, token: null, ...p,
});

/** Which people need a private profile: every guarantor plus the applicant. */
const needsProfile = (d: Director) => d.guarantor || d.isApplicant;
const blank = (v: unknown) => v === undefined || v === null || v === '';

/** Why a secure link can't be sent yet (shown inline on that person's card, never a disabled button). */
function inviteErrors(d: Director): { name?: string; email?: string; mobile?: string } {
  return {
    name: d.name.trim() ? undefined : 'Enter their full legal name.',
    email: EMAIL_RE.test(d.email) ? undefined : 'Enter their email address, for example name@example.com.',
    mobile: isAuMobile(d.mobile) ? undefined : 'Enter a mobile number starting with 04.',
  };
}

export function DirectorsScreen() {
  const { state, setField, updateState, next, prev, assessment } = useApp();
  const engineDirectors = assessment?.business?.profile.directors ?? [];
  const b = state.business;
  const directors = state.directors;
  const setDirectors = (fn: (prev: Director[]) => Director[]) => setField('directors', fn);
  const patch = (id: string, fields: Partial<Director>) => setDirectors(list => list.map(d => (d.id === id ? { ...d, ...fields } : d)));

  const [acn, setAcn] = useState(b.acn || '');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [sendTried, setSendTried] = useState<Record<string, boolean>>({});
  const [sendError, setSendError] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [sentCode, setSentCode] = useState<Record<string, string>>({});           // id → code (demo display only)
  const sync = useLumioSync();

  // Statuses come from the Lumio API (each director's private portal reports there — status only, never their answers)
  useEffect(() => {
    const changed = directors.some(d => sync.parties[d.id] && (sync.parties[d.id].status !== d.invite?.status || sync.parties[d.id].progress !== d.invite?.progress));
    if (changed) setDirectors(list => list.map(d => (sync.parties[d.id] ? { ...d, invite: { ...d.invite, ...sync.parties[d.id] } } : d)));
  }, [sync.parties]); // eslint-disable-line react-hooks/exhaustive-deps

  const isCompany = b.structure === 'company' || b.structure === 'trust';

  const doLookup = async () => {
    setBusy(true); setMsg(null);
    const res = await lookupDirectors(acn);
    setBusy(false);
    if (!res.ok) { setMsg({ tone: 'bad', text: res.error }); return; }
    setDirectors(list => {
      const out = [...list];
      res.directors.forEach(p => {
        const at = out.findIndex(d => d.name.toLowerCase() === p.name.toLowerCase());
        const isDirector = !/secretary/i.test(p.role);
        if (at !== -1) out[at] = { ...out[at], role: p.role, appointed: p.appointed, shareholding: p.shareholding ?? out[at].shareholding };
        else out.push(newPerson({ name: p.name, role: p.role, appointed: p.appointed, shareholding: p.shareholding ?? null, guarantor: isDirector, lookup: res.source }));
      });
      if (!out.some(d => d.isApplicant) && out[0]) out[0] = { ...out[0], isApplicant: true };
      return out;
    });
    const n = res.directors.length;
    const where = sourceLabel(res.source);
    setMsg({ tone: 'ok', text: `We found ${n} ${n === 1 ? 'person' : 'people'}${where ? ` on the ${where}` : ''}. Check their details below.` });
  };

  const send = async (d: Director) => {
    setSendTried(t => ({ ...t, [d.id]: true }));
    const errs = inviteErrors(d);
    if (errs.name || errs.email || errs.mobile) {
      const first = errs.name ? `dr-name-${d.id}` : errs.email ? `dr-email-${d.id}` : `dr-mobile-${d.id}`;
      document.getElementById(first)?.focus();
      return;
    }
    setSending(d.id);
    setSendError(e => ({ ...e, [d.id]: '' }));
    try {
      const r = await inviteParty(state, { ref: d.id, kind: 'director', name: d.name, email: d.email, mobile: d.mobile });
      patch(d.id, { token: r.token ?? 'sent', inviteLink: r.link, invite: { status: 'invited', progress: 0 } });
      const code = r.code;
      if (code) setSentCode(c => ({ ...c, [d.id]: code }));
    } catch {
      setSendError(e => ({ ...e, [d.id]: "We couldn't send the link. Check their email and mobile number, then try again." }));
    } finally { setSending(null); }
  };
  const remove = (d: Director) => {
    setDirectors(list => {
      const rest = list.filter(x => x.id !== d.id);
      return d.isApplicant && rest[0] && !rest.some(x => x.isApplicant) ? [{ ...rest[0], isApplicant: true }, ...rest.slice(1)] : rest;
    });
  };
  const copy = async (d: Director) => {
    if (!d.inviteLink) return;
    try { await navigator.clipboard.writeText(String(d.inviteLink)); } catch { /* clipboard blocked */ }
    setCopied(d.id); setTimeout(() => setCopied(null), 1600);
  };

  const required = directors.filter(needsProfile);
  const statusOf = (d: Director): PartyStatus => (d.isApplicant ? { status: engineDirectors.find(x => x.id === d.id)?.status ?? 'not_started' } : sync.parties[d.id] || d.invite || { status: 'not_sent' });
  /** The applicant's own card: they fill in their details in this application, not through a link (BZ-3). */
  const pillOf = (d: Director, st: PartyStatus): StatusMeta => {
    if (!d.isApplicant) return STATUS_META[st.status] || STATUS_META.not_sent;
    return st.status === 'completed' ? { label: 'Your details are done', tone: 'ok' } : { label: 'You · next steps', tone: 'info' };
  };
  const done = required.filter(d => statusOf(d).status === 'completed').length;
  // Pre-fill the applicant's personal profile from their director record
  const me = directors.find(d => d.isApplicant);
  useEffect(() => {
    if (!me || state.firstName || state.lastName || !me.name.trim()) return;
    const n = splitFullName(me.name);
    updateState({ ...n, ...(state.email ? {} : { email: me.email }), ...(state.mobile ? {} : { mobile: me.mobile }) });
  }, [me, state.firstName, state.lastName, state.email, state.mobile, updateState]);

  // "This is me": the applicant completes their personal profile in this application
  const makeMe = (d: Director) => {
    setDirectors(list => list.map(x => ({ ...x, isApplicant: x.id === d.id })));
    const n = splitFullName(d.name);
    const fill: JourneyPatch = {};
    if (!state.firstName && n.firstName) fill.firstName = n.firstName;
    if (!state.middleName && !state.noMiddleName && n.middleName) fill.middleName = n.middleName;
    if (!state.lastName && n.lastName) fill.lastName = n.lastName;
    if (!state.email && d.email) fill.email = d.email;
    if (!state.mobile && d.mobile) fill.mobile = d.mobile;
    if (Object.keys(fill).length) updateState(fill);
  };
  const sharesEntered = directors.length > 0 && directors.every(d => !blank(d.shareholding));
  const shareTotal = Math.round(directors.reduce((s, d) => s + num(d.shareholding), 0) * 100) / 100;
  const guarantors = directors.filter(d => d.guarantor).length;
  const peopleTitle = b.structure === 'sole' ? 'Business owner' : b.structure === 'partnership' ? 'Partners' : 'Directors, shareholders and guarantors';

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('directors')} · Directors and guarantors`}
        title="Who's behind"
        titleGradient="the business"
        sub={<span className="sh-sub-row"><Lock size={13} className="bz-sub-ico" /><span>Add everyone who owns or runs the business. You'll fill in your own details in the next steps, and we'll send each of the other directors a private, secure link.</span></span>}
      />

      {isCompany && (
        <Card>
          <CardTitle icon="Search">Find the company directors</CardTitle>
          <div className="dr-lookup">
            <FormField label={<>ACN {b.structure === 'trust' && <span className="dr-muted">(of the company that acts as trustee)</span>}</>} htmlFor="acn" style={{ marginBottom: 0 }}>
              <input id="acn" className="inp" inputMode="numeric" placeholder="612 345 678" value={acn ? formatAcn(acn) || acn : ''}
                onChange={e => setAcn(e.target.value.replace(/\D/g, '').slice(0, 9))} onKeyDown={e => e.key === 'Enter' && doLookup()}
                aria-invalid={acn.length === 9 && !isValidAcn(acn)} />
            </FormField>
            <Button icon={Search} loading={busy} onClick={doLookup}>Find directors</Button>
          </div>
          {msg && <div className={`dr-msg ${msg.tone}`} role={msg.tone === 'bad' ? 'alert' : 'status'}>{msg.tone === 'ok' ? <Check size={13} aria-hidden="true" /> : <AlertTriangle size={13} aria-hidden="true" />} {msg.text}</div>}
          {IS_DEMO && LOOKUP_MODE.directors === 'demo' && <div className="bz-demo">This demo uses sample directors. The live version looks them up on the ASIC company register.</div>}
        </Card>
      )}

      <Card>
        <CardTitle icon="Users">{peopleTitle}</CardTitle>
        {directors.length === 0 && <p className="dr-empty">No one added yet. {isCompany ? 'Look up the ACN above, or add each person yourself.' : 'Add each person below.'}</p>}

        <div className="dr-list">
          {directors.map((d, i) => {
            const st = statusOf(d);
            const meta = pillOf(d, st);
            const errs = sendTried[d.id] && !d.isApplicant ? inviteErrors(d) : {};
            const src = sourceLabel(d.lookup);
            const who = d.name.trim() || `Person ${i + 1}`;
            return (
              <div key={d.id} className={cn('dr-card', d.isApplicant && 'me')} data-req={`dr-${d.id}`}>
                <div className="dr-top">
                  <div className="dr-avatar" aria-hidden="true">{d.name.trim() ? d.name.trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase() : <Users size={16} />}</div>
                  <div className="dr-who">
                    <strong className="dr-title">{who}</strong>
                    <div className="dr-sub">
                      {d.appointed && <span>Appointed {new Date(d.appointed).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</span>}
                      {src && <span className="dr-src">{src}</span>}
                    </div>
                  </div>
                  <span className={`dr-pill ${meta.tone}`}>{meta.label}{!d.isApplicant && st.status === 'in_progress' && st.progress ? ` · ${st.progress}%` : ''}</span>
                  <button type="button" className="dr-icon-btn" onClick={() => remove(d)} aria-label={`Remove ${who}`}><Trash2 size={16} /></button>
                </div>

                <div className={cn('dr-fields', isCompany && 'with-shares')}>
                  <FormField label="Full legal name" htmlFor={`dr-name-${d.id}`} required error={errs.name} className="dr-f-name">
                    <input className="inp" value={d.name} onChange={e => patch(d.id, { name: e.target.value })} autoComplete="off" />
                  </FormField>
                  <FormField label="Role" htmlFor={`dr-role-${d.id}`}>
                    <select className="sel" value={d.role} onChange={e => patch(d.id, { role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
                  </FormField>
                  {isCompany && (
                    <FormField label="Shares (%)" htmlFor={`dr-share-${d.id}`} required hint="0 if they hold none">
                      <input className="inp" inputMode="decimal" placeholder="For example, 50" value={d.shareholding ?? ''}
                        onChange={e => { const v = e.target.value.replace(/[^\d.]/g, ''); patch(d.id, { shareholding: v === '' ? null : Number(v) > 100 ? '100' : v }); }} />
                    </FormField>
                  )}
                  <FormField label="Email" htmlFor={`dr-email-${d.id}`} error={errs.email} className="dr-f-email">
                    <input className="inp" type="email" placeholder="name@example.com" value={d.email} onChange={e => patch(d.id, { email: e.target.value.trim() })} autoComplete="off" />
                  </FormField>
                  <FormField label={<>Mobile <span className="dr-muted">(for their verification code)</span></>} htmlFor={`dr-mobile-${d.id}`} className="dr-f-mobile">
                    <PhoneInput value={d.mobile} onChange={v => patch(d.id, { mobile: v })} required={false} showHint={false} error={errs.mobile} />
                  </FormField>
                </div>

                <div className="dr-toggles">
                  <label className="dr-tog"><ToggleSwitch on={d.guarantor} onToggle={() => patch(d.id, { guarantor: !d.guarantor })} /> Personal guarantor</label>
                  <label className="dr-tog dr-me">
                    <input type="radio" name="dr-me" checked={d.isApplicant} onChange={() => makeMe(d)} />
                    This is me. I'm filling in this application.
                  </label>
                </div>

                {d.isApplicant && (
                  <div className="dr-invite">
                    <span className="dr-inv-txt"><ShieldCheck size={13} aria-hidden="true" /> You'll add your ID, income, assets, debts and expenses in the next steps. You don't need a link.</span>
                  </div>
                )}
                {needsProfile(d) && !d.isApplicant && (
                  <div className="dr-invite">
                    {!d.token ? (
                      <>
                        <span className="dr-inv-txt"><Lock size={13} aria-hidden="true" /> We'll email them a private link and text them a verification code. They can fill in their details in their own time.</span>
                        <Button size="sm" icon={Send} loading={sending === d.id} onClick={() => send(d)}>Send secure link</Button>
                      </>
                    ) : (
                      <>
                        <span className="dr-inv-txt">
                          <ShieldCheck size={13} aria-hidden="true" /> Link sent to {maskEmail(d.email)} · code sent to {maskMobile(d.mobile)}
                          {st.status === 'completed' && st.completedAt && <> · finished {new Date(st.completedAt).toLocaleDateString('en-AU')}</>}
                        </span>
                        <div className="dr-inv-actions">
                          <Button size="sm" variant="secondary" icon={copied === d.id ? Check : Copy} onClick={() => copy(d)}>{copied === d.id ? 'Copied' : 'Copy link'}</Button>
                          {st.status !== 'completed' && <Button size="sm" variant="secondary" icon={RefreshCw} loading={sending === d.id} onClick={() => send(d)} title="Sends a new link and code. The old link will stop working.">Resend</Button>}
                          {PROTOTYPE && st.status !== 'completed' && d.inviteLink && (
                            <a className="btn btn-secondary btn-sm" href={String(d.inviteLink)}><ExternalLink size={14} aria-hidden="true" /> Open their page (demo)</a>
                          )}
                        </div>
                        {PROTOTYPE && sentCode[d.id] && st.status !== 'completed' && (
                          <div className="dr-demo-code"><Eye size={12} aria-hidden="true" /> Demo only. Their code is <code>{sentCode[d.id]}</code>. Normally we text it to their phone and never show it here.</div>
                        )}
                      </>
                    )}
                    {sendError[d.id] && <div className="dr-msg bad dr-send-err" role="alert"><AlertTriangle size={13} aria-hidden="true" /> {sendError[d.id]}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <Button variant="secondary" icon={Plus} className="dr-add" onClick={() => setDirectors(list => [...list, newPerson({ role: b.structure === 'partnership' ? 'Partner' : b.structure === 'sole' ? 'Proprietor' : 'Director', isApplicant: list.length === 0 })])}>
          Add {b.structure === 'partnership' ? 'a partner' : b.structure === 'sole' ? 'the owner' : 'a director or guarantor'}
        </Button>

        {isCompany && directors.length > 0 && (
          <div className={cn('dr-share-total', sharesEntered && (shareTotal === 100 ? 'ok' : 'bad'))} role="status">
            {sharesEntered && shareTotal === 100 ? <Check size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            {sharesEntered
              ? (shareTotal === 100 ? 'Shareholdings add up to 100%.' : `Shareholdings add up to ${shareTotal}%. They need to add up to 100%. Add any shareholders who aren't directors, or correct the numbers.`)
              : "Enter each person's shareholding. Together they need to add up to 100%."}
          </div>
        )}
      </Card>

      {directors.length > 0 && (
        <Card>
          <CardTitle icon="ClipboardCheck">Profile progress</CardTitle>
          <div className="dr-progress">
            <div className="dr-bar" role="progressbar" aria-label="Private profiles finished" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={done}>
              <span style={{ width: `${required.length ? (done / required.length) * 100 : 0}%` }} />
            </div>
            <strong>{done} of {required.length}</strong> private profiles finished · {guarantors} guarantor{guarantors === 1 ? '' : 's'}
          </div>
          {guarantors === 0 && (
            <AnikaInsightCard variant="warning" style={{ marginTop: 14, marginBottom: 0 }}
              message="Business lenders usually need a personal guarantee from the directors of a company, including a company that acts as trustee. Without a guarantor, the application will need extra review."
              summary="No guarantor added yet." />
          )}
        </Card>
      )}

      <div className="dr-privacy">
        <Users size={14} aria-hidden="true" />
        <div><strong>How we keep each director's information private.</strong> Each person signs in with their own link and verification code. Only our credit team and the lender see their ID, income, assets, debts and expenses. You and the other directors don't. You'll only see whether they've finished.</div>
      </div>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
