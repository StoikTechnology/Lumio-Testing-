import { Check, Wallet, Sparkles, FileCheck } from "lucide-react";
import { Icon } from "../components/common/Icon";
import { useApp } from "../context/AppContext";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { StatTile, StatTiles } from '../components/ui/StatTile';
import { BtnPrimary, BtnGhost, BtnRow } from "../components/common/Button";
import { Card, CardTitle } from "../components/common/Card";
import { AnikaInsightCard } from "../components/common/AnikaInsightCard";
import { INCOME_TYPES } from "../data/incomeTypes";
import { fmt } from "../utils/format";
import "../components/ui/ALCard.css";
import { getStep } from '../constants/screens';
import type { IncomeEntry } from '../types/journey';
import "./IncomeScreen.css";

/** Kinds of job on Your profile (self employment has its own income type). */
const JOB_TYPES = ['full-time', 'part-time', 'casual', 'contract'];

export function IncomeScreen() {
  const { state, toggleIncomeType, setField, next, prev } = useApp();
  const PER_YEAR: Record<string, number | undefined> = { weekly: 52, fortnightly: 26, monthly: 12, annually: 1 };
  const entryOf = (id: string): IncomeEntry => state.incomeEntries?.[id] ?? { amount: '', frequency: '' };
  const setEntry = (id: string, fields: Partial<IncomeEntry>) =>
    setField('incomeEntries', (prev: Record<string, IncomeEntry> = {}) => ({ ...prev, [id]: { ...entryOf(id), ...fields } }));
  const toNum = (v: unknown) => parseFloat(String(v ?? '').replace(/[$,\s]/g, '')) || 0;
  // Several jobs (Your profile, for example full time and casual) all count as wage or salary.
  const jobs = (state.employmentTypes || []).filter(t => JOB_TYPES.includes(t)).length;
  const totalIncome = state.incomeTypes.reduce((sum, id) => {
    const e = entryOf(id);
    return sum + toNum(e.amount) * (PER_YEAR[e.frequency] ?? 1);
  }, 0);

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('income')} · Income`}
        title=""
        titleGradient="Income"
        sub={
          <>
            <span className="sh-sub-row">
              <Wallet size={13} style={{ color: 'var(--hover)' }} />
              <span>Choose every type of income you receive.</span>
            </span>
            <span className="sh-sub-row">
              <Sparkles size={13} style={{ color: 'var(--hover)' }} />
              <span>Anika, our AI assistant, works out the yearly total for you.</span>
            </span>
            <span className="sh-sub-row">
              <FileCheck size={13} style={{ color: 'rgba(16,185,129,0.85)' }} />
              <span>We'll ask for documents to confirm your income later.</span>
            </span>
          </>
        }
      />

      <Card>
        <CardTitle icon="Sparkles">Your income types <span className="req-star" aria-hidden="true">*</span></CardTitle>
        <div className="income-type-grid" data-req="income-types">
          {INCOME_TYPES.map((t) => (
            <button
              type="button"
              role="checkbox"
              aria-checked={state.incomeTypes.includes(t.id)}
              key={t.id}
              className={`itc ${state.incomeTypes.includes(t.id) ? "on" : ""}`}
              onClick={() => toggleIncomeType(t.id)}
            >
              <span className="itc-check">
                <Check size={11} strokeWidth={2.5} />
              </span>
              <span className="itc-icon">
                <Icon name={t.icon} size={22} />
              </span>
              <span className="itc-label">{t.label}</span>
              <span className="itc-hint">{t.hint}</span>
            </button>
          ))}
        </div>

        {state.incomeTypes.length > 0 && (
          <div className="income-entries">
            {state.incomeTypes.map((id) => {
              const type = INCOME_TYPES.find((t) => t.id === id);
              return (
                <div key={id} className="income-entry" data-req={`income-${id}`}>
                  <div className="income-entry-head">
                    <div className="income-entry-label">{type?.label}</div>
                  </div>
                  <div className="g2">
                    <div className="fld">
                      <label className="fl">Amount before tax <span className="req-star">*</span></label>
                      <input
                        className="inp"
                        placeholder="$0"
                        inputMode="decimal"
                        value={entryOf(id).amount ?? undefined}
                        onChange={(e) => setEntry(id, { amount: e.target.value })}
                      />
                    </div>
                    <div className="fld">
                      <label className="fl">Frequency <span className="req-star">*</span></label>
                      <select
                        className="sel"
                        value={entryOf(id).frequency}
                        onChange={(e) => setEntry(id, { frequency: e.target.value })}
                      >
                        <option value="">How often?</option>
                        <option value="weekly">Weekly</option>
                        <option value="fortnightly">Fortnightly</option>
                        <option value="monthly">Monthly</option>
                        <option value="annually">Annually</option>
                      </select>
                    </div>
                  </div>
                  {id === 'wage' && jobs > 1 && (
                    <AnikaInsightCard
                      variant="info"
                      title="More than one job"
                      style={{ marginTop: 4, marginBottom: 0 }}
                      message="You've told me you have more than one job. Enter your pay from all of them added together, before tax. If they pay at different times, add up a year of pay from each and choose Annually."
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* No "Check complete" or "$0 a year" before anything is entered (PF-10). */}
        {totalIncome > 0 ? (
          <>
            <AnikaInsightCard
              variant="info"
              title="Your yearly income"
              style={{ marginTop: 14 }}
              message="I've added up your income from every source as a yearly figure. Lenders use your yearly income before tax to work out how much you can borrow and whether you can comfortably afford the repayments."
            />
            <StatTiles>
              <StatTile label="Your total income" value={`${fmt(totalIncome)} a year`} note="Before tax" />
              <StatTile label="Income types" value={state.incomeTypes.length} />
            </StatTiles>
          </>
        ) : (
          <AnikaInsightCard
            variant="info"
            title="Why we ask"
            style={{ marginTop: 14 }}
            message="Choose each type of income and enter the amount before tax. I'll add it up as a yearly figure, which lenders use to check you can comfortably afford the repayments."
          />
        )}
      </Card>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
