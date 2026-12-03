import { BarChart3 } from 'lucide-react';
import { FormField } from '../components/forms/FormField';
import { MoneyInput } from '../components/forms/MoneyInput';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { Chip, Chips } from '../components/forms/Chip';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { StatTile, StatTiles } from '../components/ui/StatTile';
import { getStep } from '../constants/screens';
import { aud, fixed } from '../utils/format';
import type { BusinessFinancials, NumLike } from '../types/journey';
import './BusinessScreen.css';
import './FinancialsScreen.css';

/** "A, B and C": items keep their own capitalisation ("Director ID"). */
const listText = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join('');

const FY = (() => { const n = new Date(); const y = n.getMonth() >= 6 ? n.getFullYear() : n.getFullYear() - 1; return [y, y - 1].map(String); })();

interface MoneyProps {
  id: string;
  label: string;
  hint?: string;
  value: NumLike;
  onChange: (value: string) => void;
  allowNegative?: boolean;
}

function Money({ id, label, hint, value, onChange, allowNegative = false }: MoneyProps) {
  return (
    <FormField label={label} hint={hint} htmlFor={id}>
      <MoneyInput id={id} value={value} onChange={onChange} allowNegative={allowNegative} />
    </FormField>
  );
}

export function FinancialsScreen() {
  const { state, setField, next, prev, assessment } = useApp();
  const f = state.businessFinancials;
  const set = (fields: Partial<BusinessFinancials>) => setField('businessFinancials', (p) => ({ ...p, ...fields }));
  const biz = assessment?.business?.profile;
  const svc = assessment?.business?.svc;
  const fin = biz?.financials;

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('financials')} · Business financials`}
        title="How the business"
        titleGradient="is trading"
        sub={<span className="sh-sub-row"><BarChart3 size={13} className="bz-sub-ico" /><span>Use your last financial year's profit and loss statement or tax return. Figures from your accountant are best.</span></span>}
      />

      <Card>
        <CardTitle icon="FileSpreadsheet">Last financial year</CardTitle>
        <FormField as="group" label="Financial year ending 30 June">
          <Chips label="Financial year ending 30 June">{FY.map(y => <Chip key={y} selected={f.financialYearEnd === y} onClick={() => set({ financialYearEnd: y })}>{y}</Chip>)}</Chips>
        </FormField>
        <div className="g2">
          <Money id="turnover" label="Turnover" hint="Total sales, not including GST" value={f.turnover} onChange={(v: string) => set({ turnover: v })} />
          <Money id="np" label="Net profit before tax" hint="Choose Loss if the business made a loss" value={f.netProfit} onChange={(v: string) => set({ netProfit: v })} allowNegative />
          <Money id="dep" label="Depreciation" hint="We add this back because it isn't a cash cost" value={f.depreciation} onChange={(v: string) => set({ depreciation: v })} />
          <Money id="int" label="Interest paid" hint="We add this back and count your loan repayments separately" value={f.interestPaid} onChange={(v: string) => set({ interestPaid: v })} />
          <Money id="add" label="Other costs to add back" hint="One off costs, or director wages above the market rate" value={f.addbacks} onChange={(v: string) => set({ addbacks: v })} />
          <FormField label="Years trading" htmlFor="yrs" hint={biz?.abnMonths != null ? `Your ABN was registered ${Math.floor(biz.abnMonths / 12)} year${Math.floor(biz.abnMonths / 12) === 1 ? '' : 's'} and ${biz.abnMonths % 12} month${biz.abnMonths % 12 === 1 ? '' : 's'} ago` : 'Include any time trading under a previous business structure'}>
            <input className="inp" inputMode="numeric" placeholder="For example, 6" value={f.yearsTrading ?? ''} onChange={e => set({ yearsTrading: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
          </FormField>
        </div>
      </Card>

      <Card>
        <CardTitle icon="Landmark">Tax position</CardTitle>
        <FormField as="group" label="Have you lodged all your Business Activity Statements (BAS)?">
          <Chips label="Business Activity Statements lodged">
            <Chip selected={f.basLodged === true} onClick={() => set({ basLodged: true })}>Yes</Chip>
            <Chip selected={f.basLodged === false} onClick={() => set({ basLodged: false })}>No, some are outstanding</Chip>
            {!biz?.gstRegistered && <Chip selected={f.basLodged === 'na'} onClick={() => set({ basLodged: 'na' })}>Not registered for GST</Chip>}
          </Chips>
        </FormField>
        <div className="g2">
          <Money id="ato" label="Tax owed to the Australian Taxation Office (ATO)" hint="Include income tax, GST, PAYG withholding and super. Leave blank if none." value={f.atoDebt} onChange={(v: string) => set({ atoDebt: v })} />
          {Number(f.atoDebt) > 0 && (
            <FormField as="group" label="Are you on an ATO payment plan?">
              <Chips label="ATO payment plan">
                <Chip selected={f.atoPlan === true} onClick={() => set({ atoPlan: true })}>Yes, and it's up to date</Chip>
                <Chip selected={f.atoPlan === false} onClick={() => set({ atoPlan: false })}>No</Chip>
              </Chips>
            </FormField>
          )}
        </div>
      </Card>

      {svc && fin && (
        <Card>
          <CardTitle icon="Gauge">What lenders will see</CardTitle>
          {svc.mode === 'dscr' ? (
            <>
              <StatTiles className="fn-tiles">
                <StatTile label="Yearly earnings" value={aud(fin.ebitda)} note={fin.margin !== null ? `${(fin.margin * 100).toFixed(1)}% of turnover, before interest, tax and depreciation` : 'Before interest, tax and depreciation'} />
                <StatTile label="Available each month" value={aud(svc.netMonthly)} note="Yearly earnings divided by 12" />
                <StatTile label="Loan repayments each month" value={aud(svc.totalOutgoings)} note={`${aud(svc.commitmentsMonthly)} now, plus the new loan at a test rate of ${fixed(svc.assessmentRate)}%`} />
                <StatTile label="Repayment cover" value={`${fixed(svc.dscr)}×`} tone={svc.dscrOk ? 'positive' : 'negative'} note={`How many times earnings cover repayments. Most lenders look for ${fixed(svc.minDscr)}× or more`} />
              </StatTiles>
              {!svc.dscrOk && (
                <AnikaInsightCard variant="warning" style={{ marginTop: 14, marginBottom: 0 }}
                  message={`The business's earnings cover its loan repayments ${fixed(svc.dscr)} times. Most lenders look for at least ${fixed(svc.minDscr)} times. At this loan term, I estimate the business could comfortably afford about ${aud(svc.maxLoan)}. Check the costs you've added back with your accountant, or consider a longer term or a deposit.`}
                  summary={`Repayment cover is below ${fixed(svc.minDscr)}×.`} />
              )}
            </>
          ) : svc.mode === 'lowdoc' ? (
            <AnikaInsightCard variant="info" style={{ marginBottom: 0 }}
              message={`You may not need full financial statements for this loan. ${svc.docPath.why}. Lenders will usually ask for these documents: ${listText(svc.docPath.evidence ?? [])}. Adding your financials anyway can give you more lenders to choose from.`}
              summary="You may not need full financial statements." />
          ) : (
            <p className="fn-pending">Enter your turnover and net profit to see how well the business covers its loan repayments.{svc.lowDocReasons.length ? ` Lenders will ask for full financial statements for this application (${svc.lowDocReasons.join('; ')}).` : ''}</p>
          )}
        </Card>
      )}

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
