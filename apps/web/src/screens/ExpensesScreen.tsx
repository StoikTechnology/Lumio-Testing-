import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Users, Sparkles, SlidersHorizontal } from "lucide-react";
import { Icon } from "../components/common/Icon";
import { useApp } from "../context/AppContext";
import { ScreenHeader } from "../components/common/ScreenHeader";
import { AnikaPanel } from "../components/common/AnikaPanel";
import { BtnPrimary, BtnGhost, BtnRow } from "../components/common/Button";
import { Card, CardTitle } from "../components/common/Card";
import { AnikaInsightCard } from "../components/common/AnikaInsightCard";
import { ToggleSwitch } from "../components/forms/ToggleSwitch";
import { Stepper } from "../components/forms/Stepper";
import type { NumLike, RentDeclaration } from "../types/journey";
import { RangeSlider } from "../components/forms/RangeSlider";
import { CheckItem } from "../components/forms/FormField";
import { Button } from "../components/common/Button";
import { num } from "../utils/format";
import {
  EXPENSE_CATEGORIES,
} from "../data/expenseCategories";
import { getStep } from '../constants/screens';
import "./ExpensesScreen.css";

export function ExpensesScreen() {
  const { state, assessment, updateState, setField, stepExpense, next, prev } = useApp();

  const isMarried = state.relationshipStatus === "married";
  const isCouple  =
    state.relationshipStatus === "married" ||
    state.relationshipStatus === "defacto";
  const isRenter  = ['rent---agent', 'rent---private'].includes(state.livingStatus);

  // The household benchmark comes from the API (Python engines); no warning until it has been calculated.
  const hem = assessment?.serviceability?.hem ? Math.round(assessment.serviceability.hem) : null;

  const partnerLabel = "partner";

  // Reset shared split state when user is no longer in a couple relationship
  useEffect(() => {
    if (!isCouple) {
      updateState({ sharedExpenses: false, sharedPct: 50 });
    }
  }, [isCouple, updateState]);

  // Clear rental fields when user is no longer a renter
  useEffect(() => {
    if (!isRenter) {
      setField('rent', { sole: null, amount: '', frequency: 'Monthly', leaseCount: '', fullAmount: '' });
    }
  }, [isRenter, setField]);

  const setExpense = (id: string, v: number) =>
    updateState({ expenses: { ...state.expenses, [id]: Math.max(0, v) } });

  // Anika's figures are a suggestion, never a pre-filled answer (DS-7): nothing counts until the customer
  // chooses an amount or uses the suggestions, and they confirm the total. No childcare without dependants.
  const hasDependants = num(state.dependants) > 0;
  const suggestion = (e: (typeof EXPENSE_CATEGORIES)[number]) => (e.id === 'education' && !hasDependants ? 0 : e.defaultVal);
  const unset = EXPENSE_CATEGORIES.filter(e => state.expenses[e.id] === undefined);
  const useSuggestions = () => updateState({
    expenses: { ...Object.fromEntries(unset.map(e => [e.id, suggestion(e)])), ...state.expenses },
  });

  const totalExp      = Object.values(state.expenses).reduce((a, b) => a + b, 0);
  const yourShare     = Math.round((totalExp * state.sharedPct) / 100);
  const partnerCovers = totalExp - yourShare;

  const [pctInput,         setPctInput]         = useState(String(state.sharedPct));

  // Keep pct input display in sync when state is reset externally
  const [syncedPct, setSyncedPct] = useState(state.sharedPct);
  if (state.sharedPct !== syncedPct) {
    setSyncedPct(state.sharedPct);
    setPctInput(String(state.sharedPct));
  }

  // Rent declaration lives in context (state.rent) so serviceability can use it.
  const rent = state.rent ?? {};
  const setRent = (fields: RentDeclaration) => setField('rent', (prev: RentDeclaration = {}) => ({ ...prev, ...fields }));
  const soleRenter       = rent.sole ?? null;
  const rentalAmount     = rent.amount ?? '';
  const rentalFreq       = rent.frequency ?? 'Monthly';
  const leaseCount       = rent.leaseCount ?? '';
  const fullRentalAmount = rent.fullAmount ?? '';
  const setSoleRenter       = (v: RentDeclaration['sole']) => setRent({ sole: v });
  const setRentalAmount     = (v: NumLike) => setRent({ amount: v });
  const setRentalFreq       = (v: string) => setRent({ frequency: v });
  const setLeaseCount       = (v: NumLike) => setRent({ leaseCount: v });
  const setFullRentalAmount = (v: NumLike) => setRent({ fullAmount: v });

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('expenses')} · Living expenses`}
        title="Living"
        titleGradient="expenses"
        sub={
          <>
            <span className="sh-sub-row">
              <Sparkles size={13} style={{ color: 'var(--hover)' }} />
              <span>Anika, our AI assistant, suggests amounts for a household like yours. They only count once you choose them.</span>
            </span>
            <span className="sh-sub-row">
              <SlidersHorizontal size={13} style={{ color: 'var(--hover)' }} />
              <span>Enter what you actually spend each month, then confirm the amounts.</span>
            </span>
          </>
        }
      />

      {/* ── Household Split ─────────────────────────────────────────── */}
      {isCouple && (
        <div className="hh-split-card">
          {/* Header */}
          <div className="hh-split-head">
            <div className="hh-split-badge">
              <Users size={11} />
              Shared household costs
            </div>
            <div className="hh-split-title">
              Do you share living expenses with your {partnerLabel}?
            </div>
            <div className="hh-split-sub">
              You're {isMarried ? "married" : "in a de facto relationship"}. If
              your {partnerLabel} pays part of the household costs, you can enter
              only the share you pay.
            </div>
          </div>

          {/* Toggle row */}
          <div className="hh-split-toggle-row">
            <div className="hh-split-toggle-lbl">Shared expenses</div>
            <div className="hh-split-toggle-side">
              <span className={`hh-split-status${state.sharedExpenses ? " on" : ""}`}>
                {state.sharedExpenses ? "On" : "Off"}
              </span>
              <ToggleSwitch
                label="Shared expenses"
                on={state.sharedExpenses}
                onToggle={() =>
                  updateState({ sharedExpenses: !state.sharedExpenses })
                }
              />
            </div>
          </div>

          {/* Slider + stats when enabled */}
          {state.sharedExpenses && (
            <>
              <div className="hh-split-slider">
                <div className="hh-split-slider-row">
                  <span className="hh-split-slider-label">
                    Your share of household expenses
                  </span>
                </div>
                <RangeSlider
                  label=""
                  ariaLabel="Your share of household expenses"
                  value={state.sharedPct}
                  displayValue=""
                  min={0}
                  max={100}
                  step={5}
                  onChange={(v) => { updateState({ sharedPct: v }); setPctInput(String(v)); }}
                  minLabel="0%"
                  maxLabel="100%"
                  accentColor="var(--green)"
                />
                <div className="hh-pct-row">
                  <span className="hh-pct-label">Your share (%)</span>
                  <div className="hh-pct-wrap">
                    <input
                      className="hh-pct-input"
                      type="number"
                      min="0"
                      max="100"
                      value={pctInput}
                      onChange={e => {
                        setPctInput(e.target.value);
                        const n = parseInt(e.target.value, 10);
                        if (!isNaN(n) && n >= 0 && n <= 100) updateState({ sharedPct: n });
                      }}
                      onBlur={() => {
                        const n = parseInt(pctInput, 10);
                        const clamped = isNaN(n) ? state.sharedPct : Math.min(100, Math.max(0, n));
                        updateState({ sharedPct: clamped });
                        setPctInput(String(clamped));
                      }}
                    />
                    <span className="hh-pct-suffix">%</span>
                  </div>
                </div>
              </div>
              <div className="shared-stats">
                <div className="s-stat">
                  <div className="s-stat-lbl">Your share</div>
                  <div className="s-stat-val">{state.sharedPct}%</div>
                </div>
                <div className="s-stat">
                  <div className="s-stat-lbl">
                    Partner covers
                  </div>
                  <div className="s-stat-val">
                    ${partnerCovers.toLocaleString()}
                  </div>
                </div>
                <div className="s-stat">
                  <div className="s-stat-lbl">Your total</div>
                  <div className="s-stat-val">${yourShare.toLocaleString()}</div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Anika AI guidance — contextual per relationship status ─── */}
      <AnikaPanel
        key={isCouple ? (isMarried ? "married" : "defacto") : "single"}
        message={
          isCouple
            ? `Lenders compare your expenses with a minimum benchmark for households like yours. Make sure the amounts match what you actually pay.`
            : `Lenders compare your expenses with a minimum benchmark for households like yours, based on your dependants and income. ${assessment?.serviceability?.hem ? `For your household, it's about $${Math.round(assessment.serviceability.hem).toLocaleString('en-AU')} a month.` : 'It depends on your income and household.'} If your expenses are lower, lenders use the benchmark instead.`
        }
        thinkingMs={400}
      />

      {/* ── Rent declaration — shown only for rental residential status ─── */}
      <AnimatePresence>
        {isRenter && (
          <motion.div
            key="rent-declaration"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            style={{ marginBottom: 20 }}
          >
      <Card>
        <CardTitle icon="Home">Housing costs</CardTitle>
        <div className="rent-section" data-req="rent">
          <div className="rent-section-title">Your rent</div>
          <div className="rent-row">
            <span className="rent-label">Are you the only person on the lease?</span>
            <div className="yn-pills">
              <button
                type="button"
                aria-pressed={soleRenter === "yes"}
                className={`yn-pill ${soleRenter === "yes" ? "active" : ""}`}
                onClick={() => setSoleRenter("yes")}
              >
                Yes
              </button>
              <button
                type="button"
                aria-pressed={soleRenter === "no"}
                className={`yn-pill ${soleRenter === "no" ? "active" : ""}`}
                onClick={() => setSoleRenter("no")}
              >
                No
              </button>
            </div>
          </div>

          {soleRenter === "yes" && (
            <div className="rent-fields">
              <div className="rent-field">
                <label>Your rent</label>
                <input
                  placeholder="$0"
                  value={rentalAmount}
                  onChange={(e) => setRentalAmount(e.target.value)}
                />
              </div>
              <div className="rent-field">
                <label>Frequency</label>
                <div className="freq-pills">
                  {["Weekly", "Fortnightly", "Monthly"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={rentalFreq === f}
                      className={`freq-pill ${rentalFreq === f ? "active" : ""}`}
                      onClick={() => setRentalFreq(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {soleRenter === "no" && (
            <div className="rent-fields">
              <div className="rent-field">
                <label>People on the lease</label>
                <input
                  type="number"
                  min="1"
                  placeholder="2"
                  value={leaseCount}
                  onChange={(e) => setLeaseCount(e.target.value)}
                />
              </div>
              <div className="rent-field">
                <label>Total rent for the property</label>
                <input
                  placeholder="$0"
                  value={fullRentalAmount}
                  onChange={(e) => setFullRentalAmount(e.target.value)}
                />
              </div>
              <div className="rent-field rent-field--wide">
                <label>Frequency</label>
                <div className="freq-pills">
                  {["Weekly", "Fortnightly", "Monthly"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={rentalFreq === f}
                      className={`freq-pill ${rentalFreq === f ? "active" : ""}`}
                      onClick={() => setRentalFreq(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Monthly expense breakdown ─────────────────────────────── */}
      <Card>
        <CardTitle icon="BarChart2">Monthly expenses</CardTitle>
        {unset.length > 0 && (
          <div className="exp-suggest">
            <p>
              {unset.length === EXPENSE_CATEGORIES.length
                ? "Nothing is filled in yet. Enter your own amounts, or start from Anika's suggestions and change anything that isn't right."
                : `${unset.length} ${unset.length === 1 ? 'amount is' : 'amounts are'} still empty.`}
            </p>
            <Button variant="secondary" size="sm" icon={Sparkles} onClick={useSuggestions}>
              {unset.length === EXPENSE_CATEGORIES.length ? "Use Anika's suggestions" : "Use Anika's suggestions for the rest"}
            </Button>
          </div>
        )}
        {EXPENSE_CATEGORIES.map((e) => (
          <div key={e.id} className={`expense-row${state.expenses[e.id] === undefined ? ' er-unset' : ''}`}>
            <div className="er-left">
              <div className="er-icon">
                <Icon name={e.icon} size={20} />
              </div>
              <div>
                <div className="er-name">{e.name}</div>
                <div className="er-sub">{e.sub}</div>
                {state.expenses[e.id] === undefined && <div className="er-suggest">Suggested: ${suggestion(e).toLocaleString('en-AU')} a month</div>}
              </div>
            </div>
            <div className="er-right">
              {state.sharedExpenses && isCouple && (
                <div className="er-share">
                  Your share: $
                  {Math.round(
                    ((state.expenses[e.id] || 0) * state.sharedPct) / 100,
                  ).toLocaleString()}
                </div>
              )}
              <Stepper
                label={e.name}
                value={state.expenses[e.id] || 0}
                onDecrement={() => stepExpense(e.id, -e.step)}
                onIncrement={() => stepExpense(e.id, e.step)}
                onChange={(v: number) => setExpense(e.id, v)}
              />
            </div>
          </div>
        ))}

        <div className="total-bar" style={{ marginTop: 18 }}>
          <div>
            <div className="tb-label">Total monthly expenses</div>
            <div className="tb-sub">
              That's ${Math.round(totalExp * 12).toLocaleString()} a year
            </div>
          </div>
          <div>
            <div className="tb-val">${totalExp.toLocaleString()}</div>
          </div>
        </div>

        {hem !== null && totalExp > 0 && totalExp < hem && (
          <AnikaInsightCard
            variant="warning"
            style={{ marginTop: 12, marginBottom: 0 }}
            message={`Your expenses are below the benchmark lenders use for households like yours, which is about $${hem.toLocaleString('en-AU')} a month. Lenders use whichever figure is higher, so this may lower how much you can borrow.`}
            summary={`Lenders will use the benchmark of about $${hem.toLocaleString('en-AU')} a month instead.`}
          />
        )}
      </Card>

      <Card>
        <CardTitle icon="CheckCircle2">Confirm your living expenses <span className="req-star" aria-hidden="true">*</span></CardTitle>
        <div data-req="expenses-confirm" className="exp-confirm">
          <CheckItem checked={!!state.expensesConfirmed} onToggle={() => updateState({ expensesConfirmed: !state.expensesConfirmed })}>
            I've checked these amounts. They're what {isCouple && state.sharedExpenses ? 'our household' : 'I'} usually {isCouple && state.sharedExpenses ? 'spends' : 'spend'} each month, about ${totalExp.toLocaleString('en-AU')} in total.
          </CheckItem>
        </div>
      </Card>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
