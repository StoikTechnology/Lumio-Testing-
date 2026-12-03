import { HeartHandshake } from 'lucide-react';
import { MoneyInput } from '../forms/MoneyInput';
import { PhoneInput } from '../forms/PhoneInput';
import { FormField } from '../forms/FormField';
import { useApp } from '../../context/AppContext';
import { Chip, Chips } from '../forms/Chip';
import { AnikaInsightCard } from '../common/AnikaInsightCard';
import type { PartnerState } from '../../types/journey';
import './JointApplicant.css';

/**
 * Personal loans: a married / de facto partner's income can help cover the
 * household's living expenses (they are NOT a borrower). Lenders ask for the
 * partner's details and their 2 most recent payslips.
 */
export function PartnerIncome() {
  const { state, updateState } = useApp();
  const p = state.partner;
  const set = (f: Partial<PartnerState>) => updateState({ partner: { ...state.partner, ...f } });

  return (
    <div className="jt-card" data-req="partner">
      <div className="jt-header" style={{ cursor: 'default' }}>
        <div className="jt-icon-box"><HeartHandshake size={17} /></div>
        <div className="jt-text">
          <div className="jt-title">Does your partner's income help pay your living expenses? <span className="req-star">*</span></div>
          <div className="jt-sub">Sharing household costs can increase how much you can borrow.</div>
        </div>
      </div>
      <div className="jt-panel" style={{ paddingTop: 0 }}>
        <Chips>
          <Chip selected={state.partnerSupport === true} onClick={() => updateState({ partnerSupport: true })}>Yes, we share costs</Chip>
          <Chip selected={state.partnerSupport === false} onClick={() => updateState({ partnerSupport: false })}>No, I pay my own way</Chip>
        </Chips>

        {state.partnerSupport && (
          <>
            <AnikaInsightCard variant="info" style={{ margin: '14px 0' }}
              message="Your partner isn't borrowing, so the loan stays in your name only. Lenders need to see their income to fairly assess your share of the household's living expenses. You'll upload your partner's 2 most recent payslips with your documents."
              summary="Your partner isn't borrowing. Their income helps cover household costs." />
            <div className="jt-fields">
              <div className="fld"><label className="fl" htmlFor="pt-first">Partner's first name <span className="req-star">*</span></label>
                <input id="pt-first" className="inp" value={p.firstName} onChange={e => set({ firstName: e.target.value })} /></div>
              <div className="fld"><label className="fl" htmlFor="pt-last">Partner's last name <span className="req-star">*</span></label>
                <input id="pt-last" className="inp" value={p.lastName} onChange={e => set({ lastName: e.target.value })} /></div>
              <FormField label="Partner's mobile" required htmlFor="pt-mobile">
                <PhoneInput id="pt-mobile" value={p.mobile} onChange={v => set({ mobile: v })} />
              </FormField>
              <div className="fld"><label className="fl" htmlFor="pt-email">Partner's email <span className="req-star">*</span></label>
                <input id="pt-email" className="inp" type="email" value={p.email} onChange={e => set({ email: e.target.value.trim() })} /></div>
              <FormField label="Partner's income (before tax)" required htmlFor="pt-income">
                <MoneyInput id="pt-income" placeholder="0" value={p.income} onChange={v => set({ income: v })} />
              </FormField>
              <div className="fld"><label className="fl" htmlFor="pt-freq">How often <span className="req-star">*</span></label>
                <select id="pt-freq" className="sel" value={p.frequency} onChange={e => set({ frequency: e.target.value })}>
                  <option value="">How often?</option><option value="weekly">Weekly</option><option value="fortnightly">Fortnightly</option><option value="monthly">Monthly</option><option value="annually">Annually</option>
                </select></div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
