/**
 * ASSESSMENT CONSOLE — live backend view (staff build only)
 * Sits beside the customer journey and shows, in real time, what the API's Python
 * engines (the decision of record) do with every answer the customer gives:
 *
 *   Inputs → Income verification → Serviceability → Lender matrix → Decision
 *
 * The full assessment comes from POST /v1/staff/assess (staff sign-in required);
 * pricing controls, the quote log and the saved Aion record are the server's.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DEMO_SCENARIOS, demoNav } from './demoScenarios';
import type { DemoScenario } from './demoScenarios';
import {
  X, Activity, ArrowRight, CheckCircle2, AlertTriangle, XCircle, Clock, Download,
  FileSearch, Calculator, Grid3x3, Award, ListTree, SlidersHorizontal, Info, UserRound, Loader2, ClipboardCheck, Percent, Lock, Unlock, ShieldCheck, Building2, Database, RefreshCw, Eye, EyeOff, KeyRound, CloudOff, LogOut,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLumioSync } from '../../integrations/lumio/useLumioSync';
import { aionSections, refreshRecord, startOver } from '../../integrations/lumio/client';
import { onStaffToken, setStaffToken, staffApi, staffToken } from '../../integrations/lumio/staff';
import { SCREENS } from '../../constants/screens';
import { MATRIX_CATEGORIES as CATEGORIES, PRICING_CONTROLS } from '../../data/assessmentReference';
import { aud } from '../../utils/format';
import { shortDate } from '../../utils/dates';
import type { LucideIcon } from 'lucide-react';
import type { AionSections, PricingControlsView, QuoteLogView, StaffApplicationDetail } from '../../integrations/lumio/types';
import type { AppContextValue, Assessment, EstimateState } from '../../types/app';
import type { JourneyState } from '../../types/journey';
import type { BusinessServiceability, ConsumerServiceability, Offer, PricedResult } from '../../types/assessment';
import './AssessmentConsole.css';

type TabId = 'inputs' | 'income' | 'svc' | 'matrix' | 'pricing' | 'decision' | 'aion';
/** One lender's engine result (rules, serviceability, offer, prediction). */
type EngineResult = Assessment['results'][number];
type EngineRule = EngineResult['rules'][number];
type GoTo = AppContextValue['goTo'];
type BusinessAssessment = NonNullable<Assessment['business']>;

/** The commercial serviceability — the engine sets `business.svc` from the business assessment whenever `business` is set. */
const bizSvc = (biz: BusinessAssessment): BusinessServiceability => biz.svc as BusinessServiceability;
/** Lenders the engine priced (an offer always comes with its rate prediction). */
const isPriced = (r: EngineResult): r is PricedResult => !!r.offer;
type UpdateState = AppContextValue['updateState'];
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface ResultCfg { icon: LucideIcon; cls: string; label: string }
interface DecisionCfg { cls: string; label: string }

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'inputs', label: 'Inputs', icon: ListTree },
  { id: 'income', label: 'Income', icon: FileSearch },
  { id: 'svc', label: 'Serviceability', icon: Calculator },
  { id: 'matrix', label: 'Lender matrix', icon: Grid3x3 },
  { id: 'pricing', label: 'Pricing', icon: Percent },
  { id: 'decision', label: 'Decision', icon: Award },
  { id: 'aion', label: 'Aion record', icon: Database },
];

/** Low end of the lender's published band → predicted rate, e.g. "8.5–11.2" (just the rate when the band is missing or flat). */
function rateRange(o: Offer): string {
  const lo: unknown = Array.isArray(o.band) ? o.band[0] : undefined;
  const rate = typeof o.rate === 'number' && Number.isFinite(o.rate) ? o.rate.toFixed(1) : '—';
  return typeof lo === 'number' && Number.isFinite(lo) && lo.toFixed(1) !== rate ? `${lo.toFixed(1)}–${rate}` : rate;
}

const RESULT: Record<string, ResultCfg> = {
  pass: { icon: CheckCircle2, cls: 'ok', label: 'Pass' },
  refer: { icon: AlertTriangle, cls: 'warn', label: 'Refer' },
  warn: { icon: AlertTriangle, cls: 'warn', label: 'Warn' },
  fail: { icon: XCircle, cls: 'bad', label: 'Fail' },
  pending: { icon: Clock, cls: 'pend', label: 'Pending' },
  info: { icon: Info, cls: 'info', label: 'Info' },
  review: { icon: ClipboardCheck, cls: 'review', label: 'Lender to confirm' },
};
const DECISION: Record<string, DecisionCfg> = {
  incomplete: { cls: 'pend', label: 'Awaiting' },
  approve: { cls: 'ok', label: 'Approve' },
  refer: { cls: 'ok', label: 'In policy' },
  quote: { cls: 'warn', label: 'Quote' },
  decline: { cls: 'bad', label: 'Outside' },
};

function ResultIcon({ r, size = 14 }: { r: string | null | undefined; size?: number }) {
  const cfg = RESULT[String(r)] ?? RESULT.pending;
  const I = cfg.icon;
  return <I size={size} className={`ac-ic ac-${cfg.cls}`} aria-label={cfg.label} />;
}

const screenIndex = (id: string): number => SCREENS.findIndex(s => s.id === id);

/* ─── Pipeline strip ─────────────────────────────────────────────────────── */
function Pipeline({ a, onTab }: { a: Assessment; onTab: (tab: TabId) => void }) {
  const stages: { tab: TabId; label: string; state: string | undefined }[] = [
    { tab: 'inputs', label: 'Intake', state: a.ledger.some(g => g.rows.some(r => r.source === 'Missing')) ? 'warn' : 'ok' },
    a.business
      ? { tab: 'income', label: 'Business', state: !a.business.profile.lookedUp ? 'warn' : bizSvc(a.business).mode === 'pending' ? 'pend' : a.business.profile.profilesComplete < a.business.profile.profilesRequired ? 'warn' : 'ok' }
      : { tab: 'income', label: 'Income', state: { verified: 'ok', variance: 'warn', mismatch: 'bad', unverified: 'pend' }[a.income.status] },
    { tab: 'svc', label: 'Serviceability', state: a.recommendation.status === 'incomplete' ? 'pend' : !a.best ? 'bad' : a.best.svc.surplus >= a.best.svc.thresholds.minSurplus ? 'ok' : 'bad' },
    { tab: 'matrix', label: 'Matrix', state: a.eligible.length ? 'ok' : a.recommendation.status === 'incomplete' ? 'pend' : a.quoteRequired?.length ? 'warn' : 'bad' },
    { tab: 'decision', label: 'Offer', state: ({ recommend: 'ok', conditional: 'warn', incomplete: 'pend', quote: 'warn' } as Record<string, string | undefined>)[a.recommendation.status] ?? 'bad' },
  ];
  return (
    <div className="ac-pipe">
      {stages.map((s, i) => (
        <div key={s.tab} className="ac-pipe-item">
          <button className={`ac-pipe-stage ac-bg-${s.state}`} onClick={() => onTab(s.tab)}>
            <span className={`ac-dot ac-dot-${s.state}`} />{s.label}
          </button>
          {i < stages.length - 1 && <ArrowRight size={11} className="ac-pipe-arrow" />}
        </div>
      ))}
    </div>
  );
}

/* ─── Tab: Inputs ────────────────────────────────────────────────────────── */
function InputsTab({ a, currentId, goTo }: { a: Assessment; currentId: string | undefined; goTo: GoTo }) {
  const missing = a.ledger.flatMap(g => g.rows).filter(r => r.source === 'Missing').length;
  return (
    <div className="ac-stack">
      <p className="ac-lede">
        Everything the customer has entered so far, normalised for the engines. Rows from the screen they're on now are highlighted and update as they type.
        {missing > 0 && <> <strong>{missing} field{missing > 1 ? 's' : ''} missing</strong> — engines use defaults or mark rules pending.</>}
      </p>
      {a.ledger.map(g => (
        <section key={g.id} className="ac-card">
          <h4 className="ac-h4">{g.title}</h4>
          <div className="ac-rows">
            {g.rows.map(r => {
              const live = r.screen && r.screen === currentId;
              return (
                <button
                  key={r.label}
                  className={`ac-row${live ? ' ac-row-live' : ''}`}
                  onClick={() => r.screen && goTo(screenIndex(r.screen))}
                  title={r.screen ? `Go to ${SCREENS[screenIndex(r.screen)]?.label}` : undefined}
                >
                  <span className="ac-row-lbl">{r.label}</span>
                  <span className="ac-row-val">
                    <span key={String(r.value)} className={live ? 'ac-flash' : undefined}>{r.value}</span>
                    {r.note && <small>{r.note}</small>}
                  </span>
                  <span className={`ac-src ac-src-${r.source.toLowerCase()}`}>{r.source}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ─── Tab: Income ────────────────────────────────────────────────────────── */
function IncomeTab({ a, goTo }: { a: Assessment; goTo: GoTo }) {
  const inc = a.income;
  const slips = a.profile.documents.payslips;
  const statusText = ({
    unverified: 'Unverified — assessing on declared figures',
    verified: 'Verified — payslips support the declaration',
    variance: 'Verified with variances — review flags',
    mismatch: 'Mismatch — payslips do not support the declaration',
  } as Record<string, string | undefined>)[inc.status];
  return (
    <div className="ac-stack">
      <section className={`ac-card ac-status ac-status-${inc.status}`}>
        <div className="ac-kpis">
          <div><span>Declared (wage)</span><strong>{inc.declaredWage ? aud(inc.declaredWage) : '—'}</strong></div>
          <div><span>Payslip annualised</span><strong>{inc.payslipAnnual ? aud(inc.payslipAnnual) : '—'}</strong></div>
          <div><span>YTD run-rate</span><strong>{inc.ytdAnnual ? aud(inc.ytdAnnual) : '—'}</strong></div>
          <div><span>Used for assessment</span><strong>{aud(inc.assessedAnnual)}</strong></div>
        </div>
        <div className="ac-status-line">{statusText}{inc.variancePct !== null && inc.variancePct !== undefined ? ` · variance ${inc.variancePct > 0 ? '+' : ''}${inc.variancePct.toFixed(1)}%` : ''}</div>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Cross-checks</h4>
        <ul className="ac-checks">
          {inc.checks.map(c => (
            <li key={c.id}><ResultIcon r={c.status} /><b>{c.label}</b><span>{c.detail}</span></li>
          ))}
        </ul>
        {inc.status === 'unverified' && (
          <button className="ac-link" onClick={() => goTo(screenIndex('documentsupload'))}>Go to document upload →</button>
        )}
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Income used, by type <small>(before lender shading)</small></h4>
        <table className="ac-table">
          <tbody>
            {Object.entries(inc.byType).map(([k, v]) => (
              <tr key={k}><td>{k}</td><td className="ac-num">{aud(v)} p.a.</td></tr>
            ))}
            {!Object.keys(inc.byType).length && <tr><td colSpan={2} className="ac-muted">No income entered</td></tr>}
          </tbody>
        </table>
      </section>

      {slips.map(p => (
        <section key={p.id} className="ac-card">
          <h4 className="ac-h4">Anika extraction · {p.fileName} <small>{p.method} · {p.confidence}%</small></h4>
          <table className="ac-table">
            <tbody>
              {Object.entries(p.fields ?? {}).map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td className="ac-num">{['periodStart', 'periodEnd', 'payDate'].includes(k) ? shortDate(v) : typeof v === 'number' ? v.toLocaleString('en-AU', { minimumFractionDigits: 2 }) : String(v ?? '—')}</td>
                  <td className="ac-conf">{p.fieldConfidence?.[k] ? `${Math.round(p.fieldConfidence[k] * 100)}%` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

/* ─── Tab: Business (commercial path) ────────────────────────────────────── */
const DIR_STATUS: Record<string, [string, string]> = { not_started: ['pend', 'Not started'], not_sent: ['pend', 'Not invited'], invited: ['info', 'Link sent'], opened: ['info', 'Opened'], in_progress: ['warn', 'In progress'], completed: ['ok', 'Completed'] };
function BusinessTab({ biz, goTo }: { biz: BusinessAssessment; goTo: GoTo }) {
  const b = biz.profile, svc = bizSvc(biz), f = b.financials;
  const mo = (m: number | null | undefined) => (m === null || m === undefined ? '—' : `${Math.floor(m / 12)}y ${m % 12}m`);
  return (
    <div className="ac-stack">
      <section className={`ac-card ac-status ac-status-${b.lookedUp ? 'verified' : 'unverified'}`}>
        <div className="ac-kpis">
          <div><span>Entity</span><strong>{b.entityName || '—'}</strong></div>
          <div><span>ABN age</span><strong>{mo(b.abnMonths)}</strong></div>
          <div><span>GST</span><strong>{b.gstRegistered ? mo(b.gstMonths) : 'No'}</strong></div>
          <div><span>Docs</span><strong>{svc.docPath.label}</strong></div>
        </div>
        <div className="ac-status-line">{b.lookedUp ? `ABN ${b.abnStatus} · ${b.lookupSource} · ${b.structure}` : 'ABN not looked up yet'}{b.industry ? ` · ${b.industry}` : ''}</div>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Directors & guarantors <small>status only — personal answers stay in each director's private portal</small></h4>
        <table className="ac-table">
          <tbody>
            {b.directors.map(d => {
              const [cls, label] = DIR_STATUS[d.status] ?? DIR_STATUS.not_sent;
              return (
                <tr key={d.id}>
                  <td>{d.name || 'Unnamed'}<small>{d.role} · {d.shareholding}%{d.guarantor ? ' · guarantor' : ''}{d.isApplicant ? ' · applicant' : ''}</small></td>
                  <td className="ac-num"><span className={`ac-dot ac-dot-${cls}`} /> {label}{d.status === 'in_progress' && d.progress ? ` ${d.progress}%` : ''}</td>
                  <td className="ac-num ac-muted">{d.summary ? [d.summary.homeowner ? 'homeowner' : 'non-owner', d.summary.residency, d.summary.age ? `${d.summary.age}y` : null].filter(Boolean).join(' · ') : ''}</td>
                </tr>
              );
            })}
            {!b.directors.length && <tr><td colSpan={3} className="ac-muted">No directors added</td></tr>}
          </tbody>
        </table>
        <button className="ac-link" onClick={() => goTo(screenIndex('directors'))}>Go to directors →</button>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Business cash flow <small>house DSCR — EBITDA ÷ business debt service</small></h4>
        {svc.mode === 'dscr' ? (
          <table className="ac-table ac-wf">
            <tbody>
              <tr><td>Turnover</td><td className="ac-num">{aud(f.turnover)}</td></tr>
              <tr><td>Net profit before tax</td><td className="ac-num">{aud(f.netProfit)}</td></tr>
              <tr><td>+ Depreciation</td><td className="ac-num">{aud(f.depreciation)}</td></tr>
              <tr><td>+ Interest</td><td className="ac-num">{aud(f.interestPaid)}</td></tr>
              <tr><td>+ Other add-backs</td><td className="ac-num">{aud(f.addbacks)}</td></tr>
              <tr className="ac-sub"><td>EBITDA (annual)</td><td className="ac-num">{aud(f.ebitda)}</td></tr>
              <tr className="ac-sub"><td>Available monthly</td><td className="ac-num">{aud(svc.netMonthly)}</td></tr>
              <tr><td>Existing business debt service<small>{b.liabilities.filter(l => !l.refinance).length} facilities{b.refinanceBalance ? ` · ${aud(b.refinanceBalance)} refinanced` : ''}</small></td><td className="ac-num ac-neg">−{aud(svc.commitmentsMonthly)}</td></tr>
              <tr><td>New loan<small>at {svc.assessmentRate.toFixed(2)}% (reference + {svc.bufferPct}% buffer)</small></td><td className="ac-num ac-neg">−{aud(svc.newRepayAssess)}</td></tr>
              <tr className={`ac-total ${svc.dscr! >= svc.thresholds.minDscr ? 'ac-ok' : 'ac-bad'}`}><td>Debt-service cover</td><td className="ac-num">{svc.dscr!.toFixed(2)}×</td></tr>
            </tbody>
          </table>
        ) : <p className="ac-lede">{svc.mode === 'lowdoc' ? `${svc.docPath.label}: ${svc.docPath.why}. Evidence: ${svc.docPath.evidence.join(', ')}.` : `Financials not entered.${svc.lowDoc.reasons.length ? ` Full doc: ${svc.lowDoc.reasons.join('; ')}.` : ''}`}</p>}
        <button className="ac-link" onClick={() => goTo(screenIndex('financials'))}>Go to business financials →</button>
      </section>
    </div>
  );
}

function BusinessSvcTab({ a, biz }: { a: Assessment; biz: BusinessAssessment }) {
  const priced = a.results.filter(isPriced);
  const [lid, setLid] = useState<string | null>(null);
  const r = priced.find(x => x.lender.id === lid) ?? a.best ?? priced[0];
  // Commercial path: every lender result carries the business serviceability shape.
  const s = (r?.svc ?? biz.svc) as BusinessServiceability, t = s.thresholds;
  return (
    <div className="ac-stack">
      {priced.length > 0 && (
        <div className="ac-chips">
          {priced.map(x => (
            <button key={x.lender.id} className={`ac-chip${x === r ? ' on' : ''}`} onClick={() => setLid(x.lender.id)}>
              <span className={`ac-dot ac-dot-${DECISION[x.decision].cls}`} />{x.lender.displayName}
            </button>
          ))}
        </div>
      )}
      <section className="ac-card">
        <h4 className="ac-h4">{r ? `${r.lender.displayName} · ` : ''}commercial serviceability <small>house policy · tested at {r?.offer ? `predicted ${r.offer.rateLabel}` : 'reference rate'} + {s.bufferPct}%</small></h4>
        {s.mode === 'dscr' ? (
          <section className="ac-meters">
            <Meter label="Debt-service cover" value={s.dscr!} display={`${s.dscr!.toFixed(2)}×`} min={0.5} max={Math.max(3, s.dscr! + 0.3)} goodIfAbove threshold={t.minDscr} thresholdLabel={`Min ${t.minDscr.toFixed(2)}×`} />
            <Meter label="Monthly headroom" value={s.surplus} display={aud(s.surplus)} min={-2000} max={Math.max(5000, s.surplus + 500)} goodIfAbove threshold={0} thresholdLabel="After all business debt" />
            {s.leverage !== null && <Meter label="Leverage (debt ÷ turnover)" value={s.leverage} display={`${s.leverage.toFixed(2)}×`} min={0} max={1.5} threshold={1} thresholdLabel="Max 1.0×" />}
          </section>
        ) : <p className="ac-lede">{s.mode === 'lowdoc' ? `${s.docPath.label} — the lender assesses ${s.docPath.evidence[0].toLowerCase()}.` : 'Waiting for business financials.'}</p>}
      </section>
      {s.mode === 'dscr' && (
        <section className="ac-card ac-maxloan">
          <span>Maximum serviceable at {t.minDscr.toFixed(2)}× cover</span>
          <strong>{aud(s.maxLoan)}</strong>
          <small>Requested {aud(a.profile.loan.amount)} · EBITDA {aud(s.ebitda)} · existing debt {aud(s.commitmentsMonthly)}/mo</small>
        </section>
      )}
    </div>
  );
}

/* ─── Tab: Serviceability ────────────────────────────────────────────────── */
interface MeterProps {
  label: ReactNode;
  value: number;
  display: ReactNode;
  min: number;
  max: number;
  /** Higher is better (otherwise lower is better). */
  goodIfAbove?: boolean;
  threshold: number;
  thresholdLabel: ReactNode;
}

function Meter({ label, value, display, min, max, goodIfAbove, threshold, thresholdLabel }: MeterProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const tpct = Math.max(0, Math.min(100, ((threshold - min) / (max - min)) * 100));
  const ok = goodIfAbove ? value >= threshold : value <= threshold;
  return (
    <div className="ac-meter">
      <div className="ac-meter-top"><span>{label}</span><strong className={ok ? 'ac-ok' : 'ac-bad'}>{display}</strong></div>
      <div className="ac-meter-bar">
        <div className={`ac-meter-fill ${ok ? 'ac-fill-ok' : 'ac-fill-bad'}`} style={{ width: `${pct}%` }} />
        <div className="ac-meter-tick" style={{ left: `${tpct}%` }} />
      </div>
      <div className="ac-meter-foot">{thresholdLabel}</div>
    </div>
  );
}

function SvcTab({ a }: { a: Assessment }) {
  const priced = a.results.filter(isPriced);
  const [lid, setLid] = useState<string | null>(null);
  const r = priced.find(x => x.lender.id === lid) ?? a.best ?? priced[0];
  if (!r) return <p className="ac-lede">No lender could price this loan yet.</p>;
  // Consumer path (the business path renders BusinessSvcTab): household serviceability shape.
  const s = r.svc as ConsumerServiceability, t = s.thresholds;
  return (
    <div className="ac-stack">
      <div className="ac-chips">
        {priced.map(x => (
          <button key={x.lender.id} className={`ac-chip${x === r ? ' on' : ''}`} onClick={() => setLid(x.lender.id)}>
            <span className={`ac-dot ac-dot-${DECISION[x.decision].cls}`} />{x.lender.displayName}
          </button>
        ))}
      </div>

      <section className="ac-card">
        <h4 className="ac-h4">{r.lender.displayName} · house serviceability <small>house policy, not lender calculator · {s.termAssumed ? `term assumed ${s.term}m` : `${s.term} months`}</small></h4>
        <table className="ac-table ac-wf">
          <tbody>
            {s.incomeLines.map(l => (
              <tr key={l.type}>
                <td>{l.label}<small>{aud(l.raw)} × {Math.round(l.pct * 100)}%{l.taxable ? '' : ' · non-taxable'}</small></td>
                <td className="ac-num">{aud(l.counted / 12)}</td>
              </tr>
            ))}
            <tr className="ac-sub"><td>Gross monthly (shaded)</td><td className="ac-num">{aud(s.grossMonthly)}</td></tr>
            <tr><td>Tax + Medicare<small>on {aud(s.taxableAnnual)} taxable</small></td><td className="ac-num ac-neg">−{aud(s.taxMonthly)}</td></tr>
            <tr className="ac-sub"><td>Net monthly income</td><td className="ac-num">{aud(s.netMonthly)}</td></tr>
            <tr><td>Living expenses<small>{s.livingBasis} · declared {aud(s.declaredLiving)} · HEM {aud(s.hem)}</small></td><td className="ac-num ac-neg">−{aud(s.livingUsed)}</td></tr>
            {s.rent > 0 && <tr><td>Rent / board</td><td className="ac-num ac-neg">−{aud(s.rent)}</td></tr>}
            {s.commitments.map((c, i) => (
              <tr key={i} className={c.excluded ? 'ac-strike' : ''}>
                <td>{c.label} · {c.lender}<small>{c.basis}</small></td>
                <td className="ac-num ac-neg">{c.excluded ? '$0' : `−${aud(c.monthly)}`}</td>
              </tr>
            ))}
            <tr><td>New loan repayment<small>{r.offer ? `upper indicative ${r.offer.rateLabel.split('–').pop()} on ${aud(r.offer.principal)} financed (fees incl.) · +3% stress ${aud(r.offer.stressMonthly)}` : 'not priced'}</small></td><td className="ac-num ac-neg">−{aud(s.newRepayAssessed)}</td></tr>
            <tr className={`ac-total ${s.surplus >= t.minSurplus ? 'ac-ok' : 'ac-bad'}`}><td>Monthly surplus (UMI)</td><td className="ac-num">{aud(s.surplus)}</td></tr>
          </tbody>
        </table>
      </section>

      <section className="ac-card ac-meters">
        <Meter label="Surplus" value={s.surplus} display={aud(s.surplus)} min={-500} max={Math.max(3000, s.surplus + 200)} goodIfAbove threshold={t.minSurplus} thresholdLabel={`Min ${aud(t.minSurplus)}`} />
        <Meter label="Net surplus ratio" value={s.nsr ?? 0} display={(s.nsr ?? 0).toFixed(2)} min={0.8} max={1.6} goodIfAbove threshold={t.minNsr} thresholdLabel={`Min ${t.minNsr.toFixed(2)}`} />
        <Meter label="Debt service ratio" value={s.dsr ?? 0} display={`${(s.dsr ?? 0).toFixed(1)}%`} min={0} max={70} threshold={t.maxDsr} thresholdLabel={`Max ${t.maxDsr}%`} />
        <Meter label="Debt to income" value={s.dti ?? 0} display={`${(s.dti ?? 0).toFixed(2)}×`} min={0} max={10} threshold={t.maxDti} thresholdLabel={`Max ${t.maxDti}×`} />
      </section>

      <section className="ac-card ac-maxloan">
        <span>Maximum serviceable loan with {r.lender.displayName}</span>
        <strong>{s.maxLoan !== null ? aud(s.maxLoan) : '—'}</strong>
        <small>Requested {aud(a.profile.loan.amount)} · limited by surplus ≥ {aud(t.minSurplus)} and NSR ≥ {t.minNsr.toFixed(2)}</small>
      </section>
    </div>
  );
}

/* ─── Tab: Lender matrix ─────────────────────────────────────────────────── */
function MatrixTab({ a }: { a: Assessment }) {
  const [sel, setSel] = useState<{ lender: string; rule: string } | null>(null);
  const results = a.results;
  const ruleIndex = useMemo(() => {
    const map = new Map<string, Pick<EngineRule, 'id' | 'label' | 'category'>>();
    results.forEach(r => r.rules.forEach(rule => {
      const key = rule.id;
      if (!map.has(key)) map.set(key, { id: key, label: rule.label, category: rule.category });
    }));
    return CATEGORIES.map(cat => ({ cat, rules: [...map.values()].filter(x => x.category === cat) })).filter(g => g.rules.length);
  }, [results]);

  const cell = (r: EngineResult, ruleId: string) => r.rules.find(x => x.id === ruleId);
  const selR = sel ? results.find(x => x.lender.id === sel.lender) : undefined;
  // A selected cell always belongs to a listed lender.
  const selected = sel ? { r: selR as EngineResult, rule: cell(selR as EngineResult, sel.rule) } : null;
  const selRule = selected?.rule;

  return (
    <div className="ac-stack">
      <p className="ac-lede">Real lender policy from the supplied documents (Lender Metrix). Rows group related rules; tap a cell to see every underlying rule, its result and the source document & page. Rows marked house are Unified checks, not lender policy.</p>
      <div className="ac-matrix-wrap">
        <table className="ac-matrix">
          <thead>
            <tr>
              <th className="ac-mx-rule">Rule</th>
              {results.map(r => <th key={r.lender.id} title={r.lender.name}>{r.lender.abbr}</th>)}
            </tr>
            <tr className="ac-mx-decision">
              <th className="ac-mx-rule">Decision</th>
              {results.map(r => <th key={r.lender.id}><span className={`ac-pill ac-pill-${DECISION[r.decision].cls}`}>{DECISION[r.decision].label}</span></th>)}
            </tr>
            <tr className="ac-mx-meta">
              <th className="ac-mx-rule">Rate / policy fit</th>
              {results.map(r => <th key={r.lender.id}>{r.offer ? rateRange(r.offer) : 'Quote'}<br /><small>fit {r.approval}</small></th>)}
            </tr>
          </thead>
          <tbody>
            {ruleIndex.map(g => [
              <tr key={g.cat} className="ac-mx-cat"><td colSpan={results.length + 1}>{g.cat}</td></tr>,
              ...g.rules.map(rule => (
                <tr key={rule.id}>
                  <td className="ac-mx-rule">{rule.label}</td>
                  {results.map(r => {
                    const c = cell(r, rule.id);
                    const isSel = sel && sel.lender === r.lender.id && sel.rule === rule.id;
                    return (
                      <td key={r.lender.id} className={isSel ? 'ac-mx-sel' : ''}>
                        {c ? (
                          <button className="ac-mx-btn" onClick={() => setSel({ lender: r.lender.id, rule: rule.id })}>
                            <ResultIcon r={c.result} />
                          </button>
                        ) : <span className="ac-muted">·</span>}
                      </td>
                    );
                  })}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <div className="ac-legend">
        {['pass', 'review', 'fail', 'pending', 'info'].map(k => <span key={k}><ResultIcon r={k} size={12} /> {RESULT[k].label}</span>)}
      </div>
      {selected && selRule && (
        <section className="ac-card ac-detail">
          <h4 className="ac-h4">{selected.r.lender.displayName} · {selRule.label} <ResultIcon r={selRule.result} /></h4>
          <p className="ac-lede">{selected.r.lender.product}{selRule.reason ? ` — ${selRule.reason}` : ''}{selRule.actual ? ` · customer: ${selRule.actual}` : ''}</p>
          <ul className="ac-srcs">
            {selRule.sources.map((c, i) => (
              <li key={i}>
                <ResultIcon r={c.kind === 'house' ? selRule.result : c.kind === 'review' ? 'review' : c.kind === 'illustrative' ? 'info' : { PASS: 'pass', FAIL: 'fail', UNKNOWN: 'pending' }[c.result]} size={12} />
                <span>{c.label}<small>{c.id ? `${c.id} · ` : ''}{c.kind} · {c.source}</small></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ─── Pricing controls (server-side; changing them needs the manager role) ─ */
interface CtlRowProps {
  id: string;
  label: ReactNode;
  value: number;
  display: ReactNode;
  cfg: { min: number; max: number; step: number };
  locked?: boolean;
  disabled?: boolean;
  onToggleLock: () => void;
  onChange: (value: number) => void;
  onCommit: () => void;
  hint: ReactNode;
}

function CtlRow({ id, label, value, display, cfg, locked, disabled, onToggleLock, onChange, onCommit, hint }: CtlRowProps) {
  return (
    <div className="ac-ctl">
      <div className="ac-ctl-top">
        <label htmlFor={id}>{label}</label>
        <strong>{display}</strong>
        <button
          className={`ac-lock${locked ? ' on' : ''}`}
          onClick={onToggleLock}
          disabled={disabled}
          title={locked ? 'Unlock for brokers (manager role)' : 'Lock for brokers (manager role)'}
        >
          {locked ? <Lock size={12} /> : <Unlock size={12} />}{locked ? 'Locked' : 'Unlocked'}
        </button>
      </div>
      <input id={id} type="range" min={cfg.min} max={cfg.max} step={cfg.step} value={value}
        disabled={disabled} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} onBlur={onCommit} />
      <div className="ac-ctl-foot"><span>{hint}</span></div>
    </div>
  );
}

type Controls = Pick<PricingControlsView, 'brokerage' | 'rateFlex' | 'brokerageLocked' | 'rateFlexLocked'>;

/** Manager pricing controls — stored by the API (PUT /v1/staff/pricing-controls) and applied to every assessment. */
function PricingControls({ a, estimate }: { a: Assessment; estimate: EstimateState }) {
  const [server, setServer] = useState<PricingControlsView | null>(null);
  const [draft, setDraft] = useState<Controls | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const refreshEstimate = estimate.refresh;

  useEffect(() => {
    let live = true;
    staffApi.pricingControls().then(r => { if (live) { setServer(r); setDraft(r); } }).catch((e: unknown) => live && setErr(errMsg(e)));
    return () => { live = false; };
  }, []);

  const save = useCallback(async (next: Controls) => {
    setSaving(true);
    try {
      const r = await staffApi.setPricingControls(next);
      setServer(sv => (sv ? { ...sv, ...r } : sv));
      setDraft(r);
      setErr(null);
      refreshEstimate();
    } catch (e) {
      const status = (e as { status?: number }).status;
      setErr(status === 403 ? 'Changing pricing controls needs the manager role.' : errMsg(e));
      setDraft(server);
    } finally { setSaving(false); }
  }, [server, refreshEstimate]);

  if (!draft || !server) {
    return <section className="ac-card ac-ctls"><h4 className="ac-h4"><ShieldCheck size={13} /> Pricing controls</h4>
      <p className="ac-lede">{err ?? 'Loading the server pricing controls…'}</p></section>;
  }
  const B = server.limits?.brokerage ?? PRICING_CONTROLS.brokerage, F = server.limits?.rateFlex ?? PRICING_CONTROLS.rateFlex;
  const changed = draft.brokerage !== server.brokerage || draft.rateFlex !== server.rateFlex;
  const commit = () => { if (changed && !saving) save(draft); };
  const capped = a.results.filter((r): r is PricedResult => !!r.offer?.brokerageCap);
  const floorLimited = a.results.filter(r => r.offer?.flexLimited === 'floor');

  return (
    <section className="ac-card ac-ctls">
      <h4 className="ac-h4"><ShieldCheck size={13} /> Pricing controls <small>stored on the API · apply to every lender and every customer estimate</small>
        {saving && <span className="ac-right ac-muted"><Loader2 size={12} className="ac-spin" /> saving</span>}
      </h4>
      <CtlRow id="ctl-brok" label="Brokerage fee" value={draft.brokerage} display={aud(draft.brokerage)} cfg={B}
        locked={draft.brokerageLocked} disabled={saving} onToggleLock={() => save({ ...draft, brokerageLocked: !draft.brokerageLocked })}
        onChange={v => setDraft({ ...draft, brokerage: v })} onCommit={commit}
        hint={`${aud(B.min)}–${aud(B.max)} · financed into the loan and included in comparison rates${capped.length ? ` · capped for ${capped.map(r => `${r.lender.displayName} ${aud(r.offer.brokerageCap)}`).join(', ')}` : ''}`} />
      <CtlRow id="ctl-flex" label="Rate flex (discount)" value={draft.rateFlex} display={`−${draft.rateFlex.toFixed(2)}%`} cfg={F}
        locked={draft.rateFlexLocked} disabled={saving} onToggleLock={() => save({ ...draft, rateFlexLocked: !draft.rateFlexLocked })}
        onChange={v => setDraft({ ...draft, rateFlex: v })} onCommit={commit}
        hint={`0–${F.max.toFixed(2)}% off the predicted rate · never below a lender's floor${floorLimited.length ? ` (limited for ${floorLimited.map(r => r.lender.displayName).join(', ')})` : ''} · not on grade E · lender approval required · flex can only reduce a rate`} />
      {err && <p className="ac-lede ac-err">{err}</p>}
    </section>
  );
}

/* ─── Tab: Pricing (rate predictor) ─────────────────────────────────────── */
function PricingTab({ a, estimate }: { a: Assessment; estimate: EstimateState }) {
  const sc = a.pricing;
  const priced = a.results.filter((r): r is PricedResult => !!(r.offer && r.prediction));
  const [sel, setSel] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, string>>({});
  const [log, setLog] = useState<QuoteLogView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const sync = useLumioSync();
  const refreshEstimate = estimate.refresh;
  const r = priced.find(x => x.lender.id === sel) ?? a.best ?? priced[0];

  const loadLog = useCallback(() => staffApi.quotes().then(setLog).catch((e: unknown) => setErr(errMsg(e))), []);
  useEffect(() => { loadLog(); }, [loadLog]);

  const record = async (x: PricedResult) => {
    const actual = parseFloat(quotes[x.lender.id]);
    if (!Number.isFinite(actual) || actual <= 0 || actual > 40) return;
    try {
      await staffApi.recordQuote({ key: x.prediction.key, lender: x.lender.displayName, predicted: x.prediction.rate, actual, grade: sc.grade.id, applicationId: sync.applicationId });
      setQuotes(q => ({ ...q, [x.lender.id]: '' }));
      setErr(null);
      await loadLog();
      refreshEstimate();          // the quote log is part of the assessment input → recalibrated rates
    } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <div className="ac-stack">
      <PricingControls a={a} estimate={estimate} />
      <section className={`ac-card ac-grade ac-grade-${sc.grade.id}`}>
        <div className="ac-grade-letter">{sc.grade.id}</div>
        <div className="ac-grade-body">
          <strong>{sc.grade.label} · {sc.total}/100 risk points</strong>
          <span>{sc.grade.action}</span>
          <small>{Math.round(sc.completeness * 100)}% of the scorecard on real data · predicted Liberty {sc.lenderGrades.liberty} · Pepper tier {sc.lenderGrades.pepper} · policy {sc.version}</small>
        </div>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Risk scorecard <small>0 = best · weights set by Head of Credit</small></h4>
        <div className="ac-score">
          {sc.factors.map(f => (
            <div key={f.id} className="ac-score-row">
              <span className="ac-score-lbl">{f.label}<small>{f.input}{f.missing ? ' · missing data' : ''}</small></span>
              <span className="ac-score-bar"><i style={{ width: `${(f.points / f.max) * 100}%` }} className={f.points / f.max > 0.6 ? 'hi' : f.points / f.max > 0.3 ? 'mid' : ''} /></span>
              <span className="ac-num">{f.points}<small>/{f.max}</small></span>
            </div>
          ))}
        </div>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Rate calls <small>one rate per lender, inside its published band</small></h4>
        <div className="ac-matrix-wrap" style={{ border: 0 }}>
          <table className="ac-table">
            <thead><tr><th>Lender</th><th className="ac-num">Band</th><th className="ac-num">Predicted</th><th className="ac-num">Offered</th><th className="ac-num">Brokerage</th><th>Confidence</th><th>Actual quote</th></tr></thead>
            <tbody>
              {priced.map(x => (
                <tr key={x.lender.id} className={x === r ? 'ac-row-sel' : ''} onClick={() => setSel(x.lender.id)} style={{ cursor: 'pointer' }}>
                  <td><span className={`ac-dot ac-dot-${DECISION[x.decision].cls}`} /> {x.lender.displayName}{x.prediction.proxy && <small>grade inferred</small>}</td>
                  <td className="ac-num">{x.offer.bandLabel}</td>
                  <td className="ac-num">{x.prediction.rate.toFixed(2)}%</td>
                  <td className="ac-num"><strong>{x.offer.rateLabel}</strong>{x.offer.flex > 0 && <small>−{x.offer.flex.toFixed(2)} flex</small>}</td>
                  <td className="ac-num">{aud(x.offer.brokerage)}{x.offer.brokerageCap && <small>lender cap</small>}</td>
                  <td><span className={`ac-conf-chip ac-conf-${x.prediction.confidence.id}`}>{x.prediction.confidence.id} ±{x.prediction.expectedError.toFixed(2)}</span>
                    {x.prediction.calibration.n > 0 && <small>{x.prediction.calibration.n} quotes · MAE {x.prediction.calibration.mae?.toFixed(2) ?? '—'}</small>}</td>
                  <td onClick={e => e.stopPropagation()}>
                    <span className="ac-quote">
                      <input id={`q-${x.lender.id}`} inputMode="decimal" placeholder="%" value={quotes[x.lender.id] ?? ''}
                        onChange={e => setQuotes(q => ({ ...q, [x.lender.id]: e.target.value }))}
                        onKeyDown={e => e.key === 'Enter' && record(x)} aria-label={`Actual quoted rate from ${x.lender.displayName}`} />
                      <button onClick={() => record(x)}>Save</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {r?.prediction && (
        <section className="ac-card">
          <h4 className="ac-h4">{r.lender.displayName} · rate build-up <small>{r.prediction.explain}</small></h4>
          <table className="ac-table ac-wf">
            <tbody>
              {r.prediction.contributions.map(c => (
                <tr key={c.id} className={c.id === 'floor' ? 'ac-sub' : ''}>
                  <td>{c.label}{c.points !== undefined && <small>{c.points} risk pts</small>}</td>
                  <td className="ac-num">{c.id === 'floor' ? `${c.pct.toFixed(2)}%` : `${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(2)}%`}</td>
                </tr>
              ))}
              <tr className="ac-total"><td>Predicted rate</td><td className="ac-num">{r.prediction.rate.toFixed(2)}%</td></tr>
            </tbody>
          </table>
          {r.prediction.flags.length > 0 && <ul className="ac-checks" style={{ marginTop: 8 }}>{r.prediction.flags.map(f => <li key={f}><ResultIcon r="review" /><b>Flag</b><span>{f}</span></li>)}</ul>}
        </section>
      )}

      <section className="ac-card">
        <h4 className="ac-h4">Calibration <small>actual quotes recorded on the API teach the predictor</small></h4>
        <p className="ac-lede">
          {log && log.count
            ? `${log.count} actual quote${log.count > 1 ? 's' : ''} recorded · overall mean absolute error ${(log.mae ?? 0).toFixed(2)}%. After 3 quotes for a lender product, its average error is applied as an offset to future calls.`
            : 'No actual quotes recorded yet. Enter the rate each lender actually quotes; after 3 quotes per lender product the predictor corrects its bias automatically and the confidence shown becomes the measured error.'}
        </p>
        {err && <p className="ac-lede ac-err">{err}</p>}
      </section>
    </div>
  );
}

/* ─── Tab: Decision ──────────────────────────────────────────────────────── */
function DecisionTab({ a, state, updateState }: { a: Assessment; state: JourneyState; updateState: UpdateState }) {
  const rec = a.recommendation;
  const exportJson = () => {
    const data = {
      ranAt: a.ranAt, policyVersion: a.policyVersion, profile: a.profile, income: a.income,
      recommendation: rec,
      lenders: a.results.map(r => ({ lender: r.lender.id, decision: r.decision, approval: r.approval, offer: r.offer, rules: r.rules, serviceability: { ...r.svc, commitments: 'commitments' in r.svc ? r.svc.commitments : undefined } })),
      log: a.log,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const el = document.createElement('a');
    el.href = url; el.download = `assessment-${Date.now()}.json`; el.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="ac-stack">
      <section className={`ac-card ac-rec ac-rec-${rec.status}`}>
        <div className="ac-rec-eyebrow">{{ recommend: 'Recommended offer', conditional: 'Shortlist leader · lender assessment & quote required', no_match: 'No shortlisted lender', incomplete: 'Awaiting information', quote: 'Quote-based product · no matrix policy' }[rec.status]}</div>
        <div className="ac-rec-head">{rec.headline}</div>
        {rec.suggestion && <div className="ac-rec-sugg">{rec.suggestion}</div>}
        {rec.why.length > 0 && (<><h5>Why this lender</h5><ul>{rec.why.map(w => <li key={w}>{w}</li>)}</ul></>)}
        {rec.conditions.length > 0 && (<><h5>Conditions / outstanding</h5><ul>{rec.conditions.map(w => <li key={w}>{w}</li>)}</ul></>)}
        {(rec.scenarios?.length ?? 0) > 0 && (<><h5>What-if analysis</h5><ul>{rec.scenarios?.map(x => (
          <li key={x.id}><strong>{x.label}</strong> — {x.count ? `${x.count} eligible: ${x.lenders.join(', ')}` : 'still no match'}<br /><small>{x.detail}</small></li>
        ))}</ul></>)}
        {(rec.savingVsNext ?? 0) > 0 && <div className="ac-rec-save">Saves {aud(rec.savingVsNext ?? 0)} over the term vs {rec.nextBest}</div>}
        {(rec.quoteRequired?.length ?? 0) > 0 && <div className="ac-rec-sugg" style={{ marginTop: 8 }}>Also within documented policy, quote required: {rec.quoteRequired?.join(', ')}</div>}
      </section>

      {a.eligible.length > 0 && (
        <section className="ac-card">
          <h4 className="ac-h4">Shortlist <small>Ranking: policy fit 25% · approval likelihood 20% · lifetime cost 20% · rate 15% · fees 10% · documents 10%. “Likely” = Anika's rules-based approval estimate (uncalibrated).</small></h4>
          <table className="ac-table">
            <thead><tr><th>#</th><th>Lender</th><th className="ac-num">Rate</th><th className="ac-num">/month (max)</th><th className="ac-num">Total paid</th><th className="ac-num">Fit</th><th className="ac-num">Likely</th><th className="ac-num">Score</th></tr></thead>
            <tbody>
              {a.eligible.map((r, i) => (
                <tr key={r.lender.id}>
                  <td>{i + 1}</td>
                  <td><span className={`ac-dot ac-dot-${DECISION[r.decision].cls}`} /> {r.lender.displayName}</td>
                  <td className="ac-num">{r.offer.rateLabel}</td>
                  <td className="ac-num">{aud(r.offer.monthly)}</td>
                  <td className="ac-num">{aud(r.offer.totalCost)}</td>
                  <td className="ac-num">{r.approval}</td>
                  <td className="ac-num" title={r.likelihood?.basis}>{r.likelihood ? `${r.likelihood.pct}%` : '—'}</td>
                  <td className="ac-num">{r.score?.toFixed(1) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {(a.assumptions?.length ?? 0) > 0 && (
        <section className="ac-card">
          <h4 className="ac-h4">Assumptions sent to the matrix <small>not captured in the journey yet</small></h4>
          <ul className="ac-checks">{a.assumptions.map(x => <li key={x.field}><ResultIcon r="pending" /><b>{x.field} = {String(x.value)}</b><span>{x.why}</span></li>)}</ul>
        </section>
      )}

      <section className="ac-card ac-scenario">
        <h4 className="ac-h4"><SlidersHorizontal size={13} /> External data what-ifs <small>this console only — customer estimates use the credit file and verified bank data</small></h4>
        <label className="ac-slider">
          <span>Credit score</span>
          <input type="range" min={300} max={1000} step={5} value={state.bureauScore ?? 745}
            onChange={(e) => updateState({ bureauScore: Number(e.target.value) })} />
          <strong>{state.bureauScore ?? 'file'}</strong>
          {state.bureauScore !== null && <button type="button" className="ac-link" onClick={() => updateState({ bureauScore: null })}>Use credit file</button>}
        </label>
        <label className="ac-select">
          <span>Bank statements</span>
          <select
            value={state.bankConnected ? state.bankConduct : state.bankWhatIf ? 'none' : 'file'}
            onChange={(e) => e.target.value === 'file'
              ? updateState({ bankConnected: false, bankWhatIf: false })
              : e.target.value === 'none'
                ? updateState({ bankConnected: false, bankWhatIf: true })
                : updateState({ bankConnected: true, bankConduct: e.target.value, bankWhatIf: true })}
          >
            <option value="file">Use application data</option>
            <option value="none">Not connected</option>
            <option value="clean">Connected · clean conduct</option>
            <option value="dishonours">Connected · dishonours found</option>
            <option value="gambling">Connected · gambling flags</option>
          </select>
        </label>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Decision log <small>{a.log.length} steps</small>
          <button className="ac-link ac-right" onClick={exportJson}><Download size={12} /> Export JSON</button>
        </h4>
        <ol className="ac-log">
          {a.log.map((l, i) => (
            <li key={i} className={`ac-log-${l.level}`}>
              <span className="ac-log-stage">{l.stage}</span>
              <span className="ac-log-msg">{l.msg}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/* ─── Tab: Aion record (what the API saved) ──────────────────────────────── */
/** e.g. "5 Oct, 14:03:12" — local time a section version was saved. */
const savedTime = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
};
const STATUS_LABEL: Record<string, string> = { draft: 'Draft', submitted: 'Submitted', withdrawn: 'Withdrawn' };
const STAGE_LABEL: Record<string, string> = { new: 'New', in_review: 'In review', more_info: 'More info', approved: 'Approved', declined: 'Declined', settled: 'Settled', withdrawn: 'Withdrawn' };

/** The record as the API stored it: the Aion section catalogue + this application's saved sections (staff detail endpoint). */
function AionTab({ a }: { a: Assessment }) {
  const sync = useLumioSync();
  const [open, setOpen] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [catalog, setCatalog] = useState<AionSections | null>(null);
  const [detail, setDetail] = useState<StaffApplicationDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const appId = sync.applicationId;
  // Sections saved since the last read (journey saves bump these) → re-read the record.
  const savedStamp = Object.values(sync.sections).map(x => `${x.version}`).join(',');

  useEffect(() => { aionSections().then(setCatalog).catch((e: unknown) => setErr(errMsg(e))); }, []);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!appId) return undefined;
    let live = true;
    const t = setTimeout(() => {
      setLoading(true);
      staffApi.application(appId)
        .then(d => { if (live) { setDetail(d); setErr(null); } })
        .catch((e: unknown) => { if (live) setErr(errMsg(e)); })
        .finally(() => { if (live) setLoading(false); });
    }, 0);
    return () => { live = false; clearTimeout(t); };
  }, [appId, savedStamp, sync.submitted, reload]);
  const shown = appId ? detail : null;

  const labels: Record<string, string> = { ...(catalog?.labels ?? {}) };
  const screenOf: Record<string, string> = Object.fromEntries(Object.entries(catalog?.byScreen ?? {}).flatMap(([scr, keys]) => keys.map(k => [k, scr])));
  const saved = new Map((shown?.sections ?? []).map(x => [x.key, x]));
  const businessKeys = ['business', 'directors', 'businessFinancials', 'businessAssetsLiabilities'];
  const keys = [...new Set([...Object.keys(labels), ...saved.keys()])].filter(k => saved.has(k) || !businessKeys.includes(k) || a.business);
  const status = shown?.status ?? (sync.submitted ? 'submitted' : sync.applicationStatus);
  const stage = shown?.workflow.stage;
  return (
    <div className="ac-stack">
      <section className="ac-card">
        <div className="ac-kpis">
          <div><span>Application</span><strong>{appId ?? '—'}</strong></div>
          <div><span>Credit band</span><strong>{sync.creditBand ?? '—'}</strong></div>
          <div><span>Submission</span><strong>{status ? STATUS_LABEL[status] ?? status : '—'}{stage ? ` · ${STAGE_LABEL[stage] ?? stage}` : ''}</strong></div>
          <div><span>Saved sections</span><strong>{saved.size} of {keys.length}</strong></div>
        </div>
        <div className="ac-status-line">
          Schema {catalog?.schemaVersion ?? '…'} · read from the Lumio API (system of record) · each screen's sections are saved when the customer presses Continue
          {shown?.submittedAt ? ` · submitted ${savedTime(shown.submittedAt)}` : ''}.
          <button className="ac-link ac-right" onClick={() => { refreshRecord(); setReload(n => n + 1); }} disabled={loading}><RefreshCw size={12} className={loading ? 'ac-spin' : undefined} /> Refresh</button>
        </div>
        {!appId && <p className="ac-lede">No application yet — it's created when the customer completes their first screen.</p>}
        {err && <p className="ac-lede ac-err">{err}</p>}
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Sections saved in Aion <small>journey screen · version · saved</small>
          <button className="ac-link ac-right" onClick={() => setReveal(v => !v)}>{reveal ? <><EyeOff size={12} /> Mask personal data</> : <><Eye size={12} /> Show personal data</>}</button>
        </h4>
        <table className="ac-table">
          <tbody>
            {keys.map(k => {
              const sec = saved.get(k);
              return [
                <tr key={k} className="ac-click" onClick={() => setOpen(open === k ? null : k)}>
                  <td>{labels[k] ?? sec?.label ?? k}<small>{k}{screenOf[k] ? ` · from ${screenOf[k]}` : k === 'creditFile' ? ' · bureau via the API' : ''}</small></td>
                  <td className="ac-num">{sec ? `v${sec.version}` : ''}</td>
                  <td className="ac-num">{sec ? <><span className="ac-dot ac-dot-ok" /> saved{sec.savedAt ? <small>{savedTime(sec.savedAt)}</small> : null}</> : <span className="ac-muted">not yet</span>}</td>
                </tr>,
                open === k && sec ? (
                  <tr key={`${k}-p`}><td colSpan={3}>
                    <pre className="ac-json">{JSON.stringify(reveal ? sec.data : sec.preview, null, 2)}</pre>
                  </td></tr>
                ) : null,
              ];
            })}
          </tbody>
        </table>
      </section>

      <section className="ac-card">
        <h4 className="ac-h4">Activity <small>{sync.log.length} events this session</small></h4>
        <ol className="ac-log">
          {sync.log.slice(0, 40).map((l, i) => (
            <li key={i} className={`ac-log-${l.status === 'ok' ? 'ok' : 'error'}`}>
              <span className="ac-log-stage">{l.op}</span>
              <span className="ac-log-msg">{l.message}</span>
            </li>
          ))}
          {!sync.log.length && <li className="ac-log-info"><span className="ac-log-stage">idle</span><span className="ac-log-msg">Nothing saved yet — press Continue on a screen.</span></li>}
        </ol>
      </section>
    </div>
  );
}

/* ─── Staff sign-in ──────────────────────────────────────────────────────── */
function StaffSignIn({ message }: { message?: string | null }) {
  const [value, setValue] = useState('');
  return (
    <div className="ac-stack">
      <section className="ac-card">
        <h4 className="ac-h4"><KeyRound size={13} /> Staff sign-in</h4>
        <p className="ac-lede">The console shows the full assessment from the Lumio API, which needs your staff token. It's kept for this browser tab only.</p>
        {message && <p className="ac-lede ac-err">{message}</p>}
        <form className="ac-signin" onSubmit={e => { e.preventDefault(); if (value.trim()) setStaffToken(value); }}>
          <input type="password" autoComplete="off" placeholder="Staff token" aria-label="Staff token" value={value} onChange={e => setValue(e.target.value)} />
          <button type="submit" className="ac-link" disabled={!value.trim()}>Sign in</button>
        </form>
      </section>
    </div>
  );
}

/* ─── Demo customers ─────────────────────────────────────────────────────── */
function DemoBar({ updateState, onLoaded }: { updateState: UpdateState; onLoaded: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const load = async (sc: DemoScenario) => {
    setBusy(sc.id);
    const patch = await sc.build();
    startOver();               // a demo customer is a fresh, anonymous what-if — not the current application
    updateState({ ...patch, ...demoNav(patch.loanUse === 'business' ? 'business' : 'consumer') });
    window.scrollTo(0, 0);
    setBusy(null); setActive(sc.id); onLoaded();
  };
  return (
    <div className="ac-demo">
      <div className="ac-demo-lbl"><UserRound size={12} /> Demo customers</div>
      <div className="ac-demo-row">
        {DEMO_SCENARIOS.map(sc => (
          <button key={sc.id} className={`ac-demo-btn${active === sc.id ? ' on' : ''}`} onClick={() => load(sc)} title={sc.blurb} disabled={!!busy}>
            {busy === sc.id ? <Loader2 size={12} className="ac-spin" /> : null}{sc.label}
          </button>
        ))}
      </div>
      {active && <div className="ac-demo-blurb">{DEMO_SCENARIOS.find(x => x.id === active)?.blurb}</div>}
    </div>
  );
}

/* ─── Shell ──────────────────────────────────────────────────────────────── */
function useStaffSignedIn(): boolean {
  const [token, setToken] = useState(staffToken);
  useEffect(() => onStaffToken(setToken), []);
  return !!token;
}

export function AssessmentConsole() {
  const { state, staffAssessment: a, estimate, updateState, goTo } = useApp();
  const signedIn = useStaffSignedIn();
  const [tab, setTab] = useState<TabId>('inputs');
  if (!state.consoleOpen) return null;
  const currentId = SCREENS[state.currentScreen]?.id;
  const best = a?.best ?? null;
  const ready = signedIn && a && !estimate.staffError;

  return (
    <aside className="ac" aria-label="Assessment console">
      <header className="ac-head">
        <div className="ac-title">
          <Activity size={15} />
          <span>Assessment console</span>
          {estimate.error
            ? <span className="ac-live ac-live-off" title={estimate.error}><CloudOff size={11} /> API unreachable — retrying</span>
            : <span className={`ac-live${estimate.updating ? ' ac-live-busy' : ''}`}><i />{estimate.updating ? 'updating' : 'live'}</span>}
        </div>
        {signedIn && <button className="ac-close" onClick={() => setStaffToken(null)} aria-label="Sign out of the console" title="Sign out"><LogOut size={15} /></button>}
        <button className="ac-close" onClick={() => updateState({ consoleOpen: false })} aria-label="Close console"><X size={16} /></button>
      </header>
      {!ready ? (
        <>
          {signedIn && !estimate.staffError
            ? <div className="ac-body"><p className="ac-lede"><Loader2 size={13} className="ac-spin" /> {estimate.error ? 'The Lumio API is unreachable — retrying…' : 'Running the Python engines…'}</p></div>
            : <div className="ac-body"><StaffSignIn message={estimate.staffError} /></div>}
        </>
      ) : (
        <>
          <div className={`ac-summary${estimate.updating ? ' est-updating' : ''}`}>
            <div>
              <span>Top match</span>
              <strong>{best ? `${best.lender.displayName} · ${best.offer.rateLabel}` : 'None'}</strong>
            </div>
            <div>
              <span>{a.business ? 'Cover' : 'Surplus'}</span>
              {a.business
                ? <strong className={a.business.svc.mode !== 'dscr' || (a.business.svc.dscr ?? 0) >= a.business.svc.thresholds.minDscr ? 'ac-ok' : 'ac-bad'}>{a.business.svc.mode === 'dscr' ? `${(a.business.svc.dscr ?? 0).toFixed(2)}×` : a.business.svc.mode === 'lowdoc' ? a.business.svc.docPath.label : '—'}</strong>
                : <strong className={best && best.svc.surplus >= best.svc.thresholds.minSurplus ? 'ac-ok' : 'ac-bad'}>{best ? aud(best.svc.surplus) : '—'}</strong>}
            </div>
            <div>
              <span>Lenders</span>
              <strong>{a.eligible.length}/{a.results.length} eligible</strong>
            </div>
          </div>
          <DemoBar updateState={updateState} onLoaded={() => setTab('decision')} />
          <Pipeline a={a} onTab={setTab} />
          <nav className="ac-tabs" role="tablist">
            {TABS.map(t => {
              const I = a.business && t.id === 'income' ? Building2 : t.icon;
              return (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className={`ac-tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
                  <I size={13} /> {a.business && t.id === 'income' ? 'Business' : t.label}
                </button>
              );
            })}
          </nav>
          <div className={`ac-body${estimate.updating ? ' est-updating' : ''}`}>
            {tab === 'inputs' && <InputsTab a={a} currentId={currentId} goTo={goTo} />}
            {tab === 'income' && (a.business ? <BusinessTab biz={a.business} goTo={goTo} /> : <IncomeTab a={a} goTo={goTo} />)}
            {tab === 'svc' && (a.business ? <BusinessSvcTab a={a} biz={a.business} /> : <SvcTab a={a} />)}
            {tab === 'matrix' && <MatrixTab a={a} />}
            {tab === 'pricing' && <PricingTab a={a} estimate={estimate} />}
            {tab === 'decision' && <DecisionTab a={a} state={state} updateState={updateState} />}
            {tab === 'aion' && <AionTab a={a} />}
          </div>
          <footer className="ac-foot">Python engines on the Lumio API · policy {a.policyVersion} · ran {new Date(a.ranAt).toLocaleTimeString('en-AU')}</footer>
        </>
      )}
    </aside>
  );
}
