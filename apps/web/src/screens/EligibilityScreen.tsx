import { Fragment, useState } from 'react';
import { Check, Info } from 'lucide-react';
import { IconBadge } from '../components/common/IconBadge';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { AnikaPanel } from '../components/common/AnikaPanel';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { useGuardedContinue } from '../components/common/useGuardedContinue';
import { getStep } from '../constants/screens';
import { UnderAgeHelp } from '../components/feature/UnderAgeHelp';
import { isUnderAge } from '../validations/screenRequirements';
import type { MouseEvent } from 'react';
import './EligibilityScreen.css';

const ITEMS = [
  {
    id: 'age',
    icon: 'ShieldCheck',
    title: "I'm 18 or older",
    helper: 'Your ID will need to show your date of birth.',
    why: 'Australian law requires every lender to confirm you are 18 or older before lending to you.',
  },
  {
    id: 'income-amount',
    icon: 'Briefcase',
    title: 'I earn at least $25,000 a year',
    helper: 'This can be from a job, self employment, contract work or eligible Centrelink payments.',
    why: 'Lenders set a minimum income to check you can comfortably afford the repayments on top of your other commitments and living costs.',
  },
  {
    id: 'regular-income',
    icon: 'TrendingUp',
    title: 'My main income is regular',
    helper: 'For example, regular pay from a job, steady self employed income or ongoing Centrelink payments.',
    why: 'Regular income shows lenders you can keep up with repayments. If your income is irregular, fewer lenders may be able to help.',
  },
  {
    id: 'no-defaults',
    icon: 'FileText',
    title: "I'm not bankrupt and have no unpaid defaults",
    helper: 'Lenders check your credit history before approving a loan.',
    why: "A bankruptcy or default that isn't disclosed can lead to a declined application. Telling us now means Anika only matches you with lenders whose rules fit your credit history.",
  },
  {
    id: 'id',
    icon: 'CreditCard',
    title: 'I have acceptable ID',
    helper: 'A driver licence, passport or other accepted government ID.',
    why: "Laws that prevent money laundering and fraud require lenders to verify who you are. You'll usually need at least 1 photo ID.",
  },
];

const BUSINESS_ITEMS = [
  {
    id: 'b-abn', icon: 'BadgeCheck', title: 'The business has an active ABN',
    helper: 'Sole trader, company, trust or partnership. We look it up on the Australian Business Register.',
    why: 'Business lenders only lend to registered businesses. We use the ABN and GST registration dates to work out how long the business has been trading.',
  },
  {
    id: 'b-use', icon: 'Briefcase', title: 'The loan is more than 50% for business use',
    helper: "A loan used mainly for business isn't covered by consumer credit laws.",
    why: "If the loan is mainly for personal or household use, the law requires it to be assessed as a consumer loan under consumer credit laws. We'll ask you to sign a declaration that the loan is mainly for business.",
  },
  {
    id: 'b-directors', icon: 'Users', title: 'Every director can give a personal guarantee',
    helper: 'Each director fills in their own details privately through a secure link.',
    why: "Most business lenders ask the directors (including directors of a company that acts as trustee) to guarantee the loan. They check each guarantor's credit history and assets.",
  },
  {
    id: 'b-ato', icon: 'Landmark', title: 'Tax lodgements are up to date, or any tax debt is on a payment plan',
    helper: 'Business Activity Statements (BAS) and income tax returns are lodged. Any Australian Taxation Office (ATO) debt is on a payment plan.',
    why: "Tax debt that isn't disclosed is one of the most common reasons business loans are declined. A debt on a current ATO payment plan is often acceptable.",
  },
  ITEMS[3],
];

const ANIKA_MSG =
  "I'll check a few key things so I can find lenders and loans that suit you. It's quick and won't affect your credit score.";

export function EligibilityScreen() {
  const { state, updateState, next, prev } = useApp();
  const checked = state.checkedEligibility ?? [];
  const items = state.loanUse === 'business' ? BUSINESS_ITEMS : ITEMS;
  const [openWhy, setOpenWhy] = useState<string | null>(null);

  const toggle = (id: string) => {
    const updated = checked.includes(id)
      ? checked.filter(c => c !== id)
      : [...checked, id];
    updateState({ checkedEligibility: updated });
  };

  const toggleWhy = (id: string, e: MouseEvent) => {
    e.stopPropagation();
    setOpenWhy(prev => prev === id ? null : id);
  };

  // Continue is never disabled (DS-10): a blocked Continue marks each statement still to confirm.
  const guard = useGuardedContinue(
    items.filter(item => !checked.includes(item.id)).map(item => ({ label: `Confirm: ${item.title}`, target: `[data-req="elig-${item.id}"]` })),
    next,
  );
  const allDone   = items.every(item => checked.includes(item.id));
  // Under 18 (PF): "I'm 18 or older" not ticked after they try to continue or tick everything else, or a
  // saved date of birth under 18. Never a silent block: Anika says what they can do instead.
  const ageItem = items.some(item => item.id === 'age');
  const othersDone = items.every(item => item.id === 'age' || checked.includes(item.id));
  const showUnderAge = ageItem && !checked.includes('age') && (guard.blockedAt !== null || othersDone || isUnderAge(state.dob));
  const doneCount = items.filter(item => checked.includes(item.id)).length;
  const pct       = Math.round((doneCount / items.length) * 100);

  return (
    <div className="screen-enter">

      <ScreenHeader
        eyebrow={`Step ${getStep('eligibility')} · Eligibility check`}
        title="Eligibility"
        titleGradient="check"
        sub="Tick each statement that applies to you. Anika, our AI assistant, uses your answers to find lenders that suit you."
      />

      <AnikaPanel message={ANIKA_MSG} />

      <div className="elig-checklist-wrap">
        <div className="elig-checklist-hd">
          <div className="elig-checklist-title">Eligibility requirements</div>
          <div className="elig-checklist-right">
            <div className={`elig-count${allDone ? ' done' : ''}`}>{doneCount} / {items.length}</div>
            <div className="elig-prog-bar">
              <div className="elig-prog-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="elig-prog-pct">{pct}%</span>
          </div>
        </div>

        <div className="elig-list">
          {items.map(item => {
            const isChecked = checked.includes(item.id);
            const whyOpen   = openWhy === item.id;
            return (
              <Fragment key={item.id}>
              <div className={`elig-card${isChecked ? ' on' : ''}`} data-req={`elig-${item.id}`}>
                {/* The card is a label around a real checkbox; "Why we ask this" sits outside it (DS-14). */}
                <label className="elig-card-main">
                  <input type="checkbox" className="sr-only" checked={isChecked} onChange={() => toggle(item.id)} />
                  <IconBadge name={item.icon} iconSize={14} />
                  <span className="elig-card-info">
                    <span className="elig-card-title">{item.title}</span>
                    <span className="elig-card-helper">{item.helper}</span>
                  </span>
                  <span className="elig-check" aria-hidden="true">
                    <Check size={10} strokeWidth={3} />
                  </span>
                </label>
                <div className="elig-card-why">
                  <button
                    type="button"
                    className="elig-why-btn"
                    onClick={e => toggleWhy(item.id, e)}
                    aria-expanded={whyOpen}
                    aria-controls={`elig-why-${item.id}`}
                  >
                    <Info size={13} strokeWidth={2} aria-hidden="true" />Why we ask this
                  </button>
                  {whyOpen && (
                    <div id={`elig-why-${item.id}`} className="elig-why-body">
                      {item.why}
                    </div>
                  )}
                </div>
              </div>
              {item.id === 'age' && showUnderAge && <UnderAgeHelp dob={state.dob} from="eligibility" />}
              </Fragment>
            );
          })}
        </div>
      </div>

      <BtnRow missing={guard.missing} blockedAt={guard.blockedAt}>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={guard.onContinue}>Continue →</BtnPrimary>
      </BtnRow>

    </div>
  );
}
