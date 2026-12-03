import { Scale, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { Button, BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { FormField } from '../components/forms/FormField';
import { MoneyInput } from '../components/forms/MoneyInput';
import { ToggleSwitch } from '../components/forms/ToggleSwitch';
import { StatTile, StatTiles } from '../components/ui/StatTile';
import { getStep } from '../constants/screens';
import { aud } from '../utils/format';
import { BUSINESS_ASSET_LABEL as ASSET_LABEL, BUSINESS_LIABILITY_LABEL as LIAB_LABEL } from '../data/assessmentReference';
import type { BusinessAsset, BusinessLiability } from '../types/journey';
import './BusinessScreen.css';
import './BusinessALScreen.css';

const uid = () => `${Date.now()}${Math.round(Math.random() * 1e4)}`;

/**
 * Business assets and debts (BZ-4): every field has a visible label (no placeholder labels), money in
 * MoneyInput, the type select gets the full width on phone, and the switch is visible when off.
 */
export function BusinessALScreen() {
  const { state, setField, next, prev, assessment } = useApp();
  const assets = state.businessAssets;
  const liabs = state.businessLiabilities;
  const biz = assessment?.business?.profile;
  const setA = (fn: (prev: BusinessAsset[]) => BusinessAsset[]) => setField('businessAssets', fn);
  const setL = (fn: (prev: BusinessLiability[]) => BusinessLiability[]) => setField('businessLiabilities', fn);
  const patchA = (id: string, f: Partial<BusinessAsset>) => setA(list => list.map(a => (a.id === id ? { ...a, ...f } : a)));
  const patchL = (id: string, f: Partial<BusinessLiability>) => setL(list => list.map(l => (l.id === id ? { ...l, ...f } : l)));
  const revolving = (t: string) => t === 'overdraft' || t === 'creditcard';
  const net = biz?.netPosition ?? 0;

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('businessal')} · Business assets and debts`}
        title="What the business"
        titleGradient="owns and owes"
        sub={<span className="sh-sub-row"><Scale size={13} className="bz-sub-ico" /><span>Only include what the business owns or owes. Each director adds their personal assets and debts in their own private profile.</span></span>}
      />

      <Card>
        <CardTitle icon="Wallet">Business assets</CardTitle>
        {assets.length === 0 && <p className="bal-empty">No assets added. Add cash, vehicles, equipment, stock or money owed to the business.</p>}
        <div className="bal-list">
          {assets.map((a, i) => (
            <div key={a.id} className="bal-item" data-req={`bal-asset-${a.id}`}>
              <div className="bal-grid bal-grid-a">
                <FormField label="Type" htmlFor={`bal-a-type-${a.id}`} className="bal-type">
                  <select className="sel" value={a.type} onChange={e => patchA(a.id, { type: e.target.value })}>
                    {Object.entries(ASSET_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </FormField>
                <FormField label="Description (optional)" htmlFor={`bal-a-desc-${a.id}`}>
                  <input className="inp" placeholder="For example, 2 delivery vans" value={a.description || ''} onChange={e => patchA(a.id, { description: e.target.value })} />
                </FormField>
                <FormField label="Value" htmlFor={`bal-a-value-${a.id}`}>
                  <MoneyInput value={a.value} onChange={v => patchA(a.id, { value: v })} />
                </FormField>
                <Button variant="danger-ghost" size="sm" icon={Trash2} className="bal-del" aria-label={`Remove asset ${i + 1}`} onClick={() => setA(list => list.filter(x => x.id !== a.id))}>Remove</Button>
              </div>
            </div>
          ))}
        </div>
        <Button variant="secondary" icon={Plus} className="bal-add" onClick={() => setA(list => [...list, { id: uid(), type: 'cash', description: '', value: '' }])}>Add an asset</Button>
      </Card>

      <Card>
        <CardTitle icon="Receipt">Business debts</CardTitle>
        {liabs.length === 0 && <p className="bal-empty">No business debts added. Add loans, overdrafts, cards, leases or money owed to the ATO.</p>}
        <div className="bal-list">
          {liabs.map((l, i) => {
            const rev = revolving(l.type);
            return (
              <div key={l.id} className="bal-item" data-req={`bal-debt-${l.id}`}>
                <div className="bal-grid bal-grid-l">
                  <FormField label="Type" htmlFor={`bal-l-type-${l.id}`} className="bal-type">
                    <select className="sel" value={l.type} onChange={e => patchL(l.id, { type: e.target.value })}>
                      {Object.entries(LIAB_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </FormField>
                  <FormField label="Lender" htmlFor={`bal-l-lender-${l.id}`}>
                    <input className="inp" placeholder="For example, Westpac" value={l.lender || ''} onChange={e => patchL(l.id, { lender: e.target.value })} />
                  </FormField>
                  <FormField label={rev ? 'Limit' : 'Balance owing'} htmlFor={`bal-l-amount-${l.id}`}>
                    <MoneyInput value={rev ? l.limit : l.balance} onChange={v => patchL(l.id, rev ? { limit: v } : { balance: v })} />
                  </FormField>
                  <FormField label="Monthly repayment" htmlFor={`bal-l-monthly-${l.id}`}>
                    <MoneyInput value={l.monthly} onChange={v => patchL(l.id, { monthly: v })} />
                  </FormField>
                  <Button variant="danger-ghost" size="sm" icon={Trash2} className="bal-del" aria-label={`Remove debt ${i + 1}`} onClick={() => setL(list => list.filter(x => x.id !== l.id))}>Remove</Button>
                </div>
                {!rev && l.type !== 'ato' && (
                  <label className="bal-refi">
                    <ToggleSwitch on={!!l.refinance} onToggle={() => patchL(l.id, { refinance: !l.refinance })} />
                    Pay this out with the new loan
                  </label>
                )}
              </div>
            );
          })}
        </div>
        <Button variant="secondary" icon={Plus} className="bal-add" onClick={() => setL(list => [...list, { id: uid(), type: 'equipment', lender: '', balance: '', limit: '', monthly: '', refinance: false }])}>Add a debt</Button>
      </Card>

      {biz && (assets.length > 0 || liabs.length > 0) && (
        <StatTiles className="bal-tiles">
          <StatTile label="Assets" value={aud(biz.assetsTotal)} />
          <StatTile label="Debts" value={aud(biz.liabTotal)} note="Full limits counted for overdrafts and cards" />
          <StatTile label="Net position" value={aud(net)} tone={net < 0 ? 'negative' : 'neutral'} />
          <StatTile label="Repayments" value={`${aud(biz.existingMonthly)} a month`} note="After any debts are paid out" />
        </StatTiles>
      )}

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
