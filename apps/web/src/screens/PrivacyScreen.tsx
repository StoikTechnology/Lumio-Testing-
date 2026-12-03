import { useState } from 'react';
import { ChevronDown, ExternalLink, FileText, Send } from 'lucide-react';
import { CheckItem } from '../components/forms/FormField';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { PRIVACY_SECTIONS, DECLARATIONS, CONSENT_DOCUMENTS, DOCUMENTS_DECLARATION } from '../data/privacyData';
import { getStep } from '../constants/screens';
import { cn } from '../utils/cn';
import './PrivacyScreen.css';

export function PrivacyScreen() {
  const { state, toggleConsent, next, prev, flow } = useApp();
  const isDirector = flow === 'director';
  const declarations = isDirector
    ? [...DECLARATIONS, state.portalKind === 'joint'
      ? 'I understand that as a joint borrower I will be jointly and severally liable for the loan. This means I am responsible for repaying the whole loan, not just my share. I confirm that I live at the same address as the main applicant, and that I am married to them or in a de facto relationship with them.'
      : `I understand I may be asked to give a personal guarantee for the loan to ${state.directorEntity || 'the business'}. Before anything is signed, I will receive the guarantee and a recommendation to get independent legal advice.`]
    : DECLARATIONS;
  const [openPanel, setOpenPanel] = useState<number | null>(0);

  function togglePanel(i: number) {
    setOpenPanel(prev => prev === i ? null : i);
  }

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('privacy')} · Privacy and consent`}
        title="Privacy and"
        titleGradient="consent"
        sub={
          <>
            <span className="sh-sub-row">
              <FileText size={13} className="sh-ico" aria-hidden="true" />
              <span>Read our Credit Guide and Privacy Policy, then confirm each declaration.</span>
            </span>
            <span className="sh-sub-row">
              <Send size={13} className="sh-ico" aria-hidden="true" />
              <span>{isDirector ? 'Your profile goes privately to the Lumio Finance credit team. The main applicant only sees that you\'ve finished.' : 'Once you confirm, you\'ll check a summary of your application before we match you with lenders.'}</span>
            </span>
          </>
        }
      />

      <Card>
        <CardTitle icon="FileText">Our Credit Guide and Privacy Policy</CardTitle>
        <p className="priv-docs-lead">These are the full documents. The summaries below don't replace them.</p>
        <ul className="priv-docs">
          {CONSENT_DOCUMENTS.map(d => (
            <li key={d.id}>
              {d.url ? (
                <a className="priv-doc" href={d.url} target="_blank" rel="noopener noreferrer">
                  <FileText size={18} aria-hidden="true" />
                  <span className="priv-doc-text">
                    <strong>{d.title}</strong>
                    <small>{d.versionLabel} version · opens in a new tab</small>
                  </span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              ) : (
                <span className="priv-doc priv-doc--none">
                  <FileText size={18} aria-hidden="true" />
                  <span className="priv-doc-text">
                    <strong>{d.title}</strong>
                    <small>{d.versionLabel} version · the link appears in a live build</small>
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle icon="ClipboardList">Important information</CardTitle>
        {PRIVACY_SECTIONS.map((s, i) => (
          <div key={i} className="priv-section">
            <button type="button" className="priv-head" onClick={() => togglePanel(i)} aria-expanded={openPanel === i} aria-controls={`priv-body-${i}`}>
              <span>{s.title}</span>
              <ChevronDown size={16} className={cn('priv-chev', openPanel === i && 'open')} aria-hidden="true" />
            </button>
            {openPanel === i && (
              <div id={`priv-body-${i}`} className="priv-body open">{s.body}</div>
            )}
          </div>
        ))}
      </Card>

      <Card>
        <CardTitle icon="CheckCircle2">Declarations</CardTitle>
        {declarations.map((d, i) => (
          <div key={i} className="consent-row" data-req={`consent-${i}`}>
            <CheckItem checked={state.checkedConsents.includes(i)} onToggle={() => toggleConsent(i)}>
              {d}
              {i === DOCUMENTS_DECLARATION && <span className="consent-versions"> ({CONSENT_DOCUMENTS.map(x => `${x.title}, ${x.versionLabel}`).join(' · ')})</span>}
            </CheckItem>
          </div>
        ))}
      </Card>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>{isDirector ? 'Submit my profile →' : 'Continue →'}</BtnPrimary>
      </BtnRow>
    </div>
  );
}
