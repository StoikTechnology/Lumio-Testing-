import { User, Building2, ShieldCheck, Check, Sparkles } from 'lucide-react';
import { BRAND } from '../constants/brand';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnRow } from '../components/common/Button';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { PRODUCT_CATALOG } from '../data/products';
import { getStep } from '../constants/screens';
import { ADVANCE_HINT, useChoiceAdvance } from '../components/forms/choiceAdvance';
import type { LoanUse, ProductId } from '../types/journey';
import type { LucideIcon } from 'lucide-react';
import './LoanUseScreen.css';

interface LoanUseOption {
  id: LoanUse;
  icon: LucideIcon;
  title: string;
  desc: string;
  points: string[];
}

const OPTIONS: LoanUseOption[] = [
  {
    id: 'personal', icon: User, title: 'For personal use',
    desc: 'A loan in your own name for yourself or your household.',
    points: ['Personal loans', 'Car, caravan, motorcycle and motorhome loans', 'Assessed on your personal income'],
  },
  {
    id: 'business', icon: Building2, title: 'For business use',
    desc: 'A loan for a business with an Australian Business Number (ABN), whether a sole trader, company, trust or partnership.',
    points: ['Vehicles used more than 50% for business', 'Equipment loans', 'Unsecured business loans'],
  },
];

export function LoanUseScreen() {
  const { state, updateState, next } = useApp();
  const advance = useChoiceAdvance();

  const choose = (use: LoanUse) => {
    if (use === state.loanUse) return;
    // ProductId mirrors the ids in contracts/reference-data/products.json.
    updateState({ loanUse: use, loanType: PRODUCT_CATALOG[use][0].id as ProductId, completedScreens: [] });
  };

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('loanuse')} · Get started`}
        title="Personal or"
        titleGradient="business"
        sub={<>
          <span className="sh-sub-row lu-brand-line"><Sparkles size={13} className="sh-ico" aria-hidden="true" /><span>{BRAND.line} We compare lenders for you.</span></span>
          <span className="sh-sub-row"><ShieldCheck size={13} style={{ color: 'rgba(16,185,129,0.85)' }} /><span>This decides which lenders and credit laws apply. You can change it later.</span></span>
        </>}
      />

      <span id="lu-hint" className="sr-only">Press Enter to choose and continue.</span>
      <div className="lu-grid" role="radiogroup" aria-label="Loan use">
        {OPTIONS.map(o => {
          const on = state.loanUse === o.id;
          const I = o.icon;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} className={`lu-card${on ? ' on' : ''}`} onClick={() => choose(o.id)}
              onDoubleClick={e => { choose(o.id); advance?.(e.currentTarget); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); choose(o.id); advance?.(e.currentTarget); } }}
              title={ADVANCE_HINT} aria-describedby="lu-hint">
              <span className="lu-ring">{on && <Check size={13} strokeWidth={3} />}</span>
              <span className="lu-icon"><I size={26} /></span>
              <span className="lu-title">{o.title}</span>
              <span className="lu-desc">{o.desc}</span>
              <ul className="lu-points">{o.points.map(p => <li key={p}>{p}</li>)}</ul>
            </button>
          );
        })}
      </div>

      <AnikaInsightCard
        variant="info"
        style={{ marginTop: 16 }}
        message={state.loanUse === 'business'
          ? 'Lenders assess a business loan on the business: its ABN and GST history, its trading results and the people who guarantee the loan. Each guarantor fills in their own details privately through a secure link.'
          : 'Personal loans are covered by consumer credit laws. Lenders look at your income, expenses and existing debts to check the loan suits you and that you can afford it.'}
        summary={state.loanUse === 'business' ? 'Business use: assessed on the business and its directors.' : 'Personal use: covered by consumer credit laws.'}
      />

      <BtnRow>
        <span />
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
