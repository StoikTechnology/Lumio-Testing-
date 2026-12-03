import { IS_DEMO } from '../../constants/env';
import { PhoneInput } from '../forms/PhoneInput';
import { FormField } from '../forms/FormField';
import { Button } from '../common/Button';
import { useEffect, useState } from 'react';
import { Users, Send, CheckCircle2, Copy, Check, RefreshCw, ExternalLink, Eye, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ToggleSwitch } from '../forms/ToggleSwitch';
import { AnikaInsightCard } from '../common/AnikaInsightCard';
import { inviteParty } from '../../integrations/lumio/client';
import { useLumioSync } from '../../integrations/lumio/useLumioSync';
import { maskEmail, maskMobile, STATUS_META } from '../../services/directorInvites';
import { isAuMobile } from '../../validations/screenRequirements';
import type { JointApplicantState } from '../../types/journey';
import './JointApplicant.css';

// Demo helpers ("Open their page", their verification code) only in demo builds (DS-5).
const PROTOTYPE = IS_DEMO;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Joint application (asset loans, married / de facto). The second applicant
 * completes their own profile privately through a secure link; the main
 * applicant only sees a status.
 */
export function JointApplicant() {
  const { state, updateState } = useApp();
  const j = state.joint;
  const set = (f: Partial<JointApplicantState>) => updateState({ joint: { ...state.joint, ...f } });
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const sync = useLumioSync();
  const apiStatus = sync.parties.joint ?? null;

  useEffect(() => {
    if (apiStatus && (apiStatus.status !== j.invite?.status || apiStatus.progress !== j.invite?.progress)) updateState({ joint: { ...state.joint, invite: apiStatus } });
  }, [apiStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = j.name.trim().split(/\s+/).length >= 2 && EMAIL_RE.test(j.email) && isAuMobile(j.mobile);
  const send = async () => {
    try {
      const r = await inviteParty(state, { ref: 'joint', kind: 'joint', name: j.name, email: j.email, mobile: j.mobile });
      set({ token: r.token ?? 'sent', inviteLink: r.link, invite: { status: 'invited', progress: 0 } });
      setCode(r.code);
    } catch { /* the save indicator shows the error */ }
  };
  const copy = async () => {
    if (!j.inviteLink) return;
    try { await navigator.clipboard.writeText(String(j.inviteLink)); } catch { /* clipboard blocked */ }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const st = apiStatus || j.invite;
  const meta = STATUS_META[String(st?.status)] ?? STATUS_META.not_sent;

  return (
    <div className="jt-card" data-req="joint">
      {/* A label around the switch: the whole header toggles it, with no nested controls. */}
      <label className="jt-header">
        <div className="jt-icon-box"><Users size={17} /></div>
        <div className="jt-text">
          <div className="jt-title">Apply jointly with your partner?</div>
          <div className="jt-sub">Two incomes can increase what you can borrow. You'll both be responsible for the loan.</div>
        </div>
        <ToggleSwitch on={state.jointApplicant} onToggle={() => updateState({ jointApplicant: !state.jointApplicant })} />
      </label>

      {state.jointApplicant && (
        <div className="jt-panel">
          <AnikaInsightCard variant="info" style={{ marginBottom: 14 }}
            title="What a joint application means"
            message="In a joint application, you and your partner borrow the money together. Each of you is responsible for the whole loan, not just half. Lenders only accept joint applicants who are married or in a de facto relationship and live at the same address. That's because they assess you as one household. Your partner completes their own details privately through a secure link. You'll only see when they've finished, not what they entered."
            summary="You're both fully responsible. You must be married or de facto and live together." />

          <div className="jt-fields">
            <div className="fld">
              <label className="fl" htmlFor="jt-name">Your partner's full name <span className="req-star">*</span></label>
              <input id="jt-name" className="inp" placeholder="First and last name" value={j.name} onChange={e => set({ name: e.target.value })} />
            </div>
            <FormField label="Relationship">
              <input className="inp" value={state.relationshipStatus === 'married' ? 'Married' : 'De facto'} readOnly data-skip-validation="true" />
            </FormField>
            <FormField label="Mobile" required htmlFor="jt-mobile">
              <PhoneInput id="jt-mobile" value={j.mobile} onChange={v => set({ mobile: v })} />
            </FormField>
            <div className="fld">
              <label className="fl" htmlFor="jt-email">Email <span className="req-star">*</span></label>
              <input id="jt-email" className="inp" type="email" placeholder="partner@example.com" value={j.email} onChange={e => set({ email: e.target.value.trim() })} />
            </div>
          </div>

          <label className="jt-confirm">
            <input type="checkbox" checked={j.sameAddress} onChange={e => set({ sameAddress: e.target.checked })} />
            <span>We live together at the same address and are {state.relationshipStatus === 'married' ? 'married' : 'in a de facto relationship'}. <span className="req-star">*</span></span>
          </label>

          {!j.token ? (
            <Button className="jt-cta" icon={Send} onClick={send} disabled={!valid || !j.sameAddress} title={valid ? '' : 'Add their full name, mobile and email first'}>
              Send secure link
            </Button>
          ) : (
            <div className="jt-status">
              <div className="jt-status-top">
                <span className={`jt-pill ${meta.tone}`}>{meta.label}{st?.status === 'in_progress' && st.progress ? ` · ${st.progress}%` : ''}</span>
                <span className="jt-sent-to"><Lock size={11} /> Link sent to {maskEmail(j.email)} · verification code sent to {maskMobile(j.mobile)}</span>
              </div>
              {st?.status === 'completed'
                ? <div className="jt-sent"><CheckCircle2 size={15} /> {j.name.split(' ')[0]} has finished their details.</div>
                : (
                  <div className="jt-actions">
                    <button type="button" className="jt-link" onClick={copy}>{copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy link'}</button>
                    <button type="button" className="jt-link" onClick={send}><RefreshCw size={12} /> Resend</button>
                    {PROTOTYPE && j.inviteLink && <a className="jt-link" href={String(j.inviteLink)}><ExternalLink size={12} /> Open their page (demo)</a>}
                  </div>
                )}
              {PROTOTYPE && code && st?.status !== 'completed' && (
                <div className="jt-demo"><Eye size={12} /> Demo only. Verification code: <code>{code}</code></div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
