import { useEffect } from 'react';
import { FileText, Sparkles, Trash2, CheckCircle2, AlertTriangle, XCircle, Clock, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { listDocuments } from '../../integrations/lumio/client';
import { finishUpload } from '../../screens/documents/documentStore';
import { payslipFromDocument, usePayslips } from './usePayslips';
import { aud } from '../../utils/format';
import { shortDate } from '../../utils/dates';
import { cn } from '../../utils/cn';
import type { ReactElement } from 'react';
import type { Payslip, PayslipFields } from '../../types/journey';
import './PayslipExtraction.css';

/** How often to check on extractions the API queued for retry (LLM service unavailable). */
const PENDING_POLL_MS = 5000;

const FIELD_ROWS: [keyof PayslipFields, string][] = [
  ['employer', 'Employer'],
  ['employeeName', 'Employee name'],
  ['frequency', "How often you're paid"],
  ['payDate', 'Pay date'],
  ['grossThisPeriod', 'Pay before tax'],
  ['baseThisPeriod', 'Base pay'],
  ['variableThisPeriod', 'Overtime and allowances'],
  ['taxThisPeriod', 'Tax withheld'],
  ['netThisPeriod', 'Pay after tax'],
  ['ytdGross', 'Pay before tax so far this financial year'],
];
const FIELD_LABEL = new Map<string, string>(FIELD_ROWS);
const DATE_FIELDS = new Set<string>(['periodStart', 'periodEnd', 'payDate']);

const fmtVal = (k: string, v: unknown): string => {
  if (v === undefined || v === null || v === '') return 'Not found';
  if (DATE_FIELDS.has(k)) return shortDate(v);
  if (typeof v === 'number') return '$' + v.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return String(v);
};

const BADGE: Record<string, (p: Payslip) => string> = {
  extracted: p => `Details found · ${p.confidence}% confidence`,
  needs_review: () => 'Needs checking',
  pending: () => 'Waiting to be read',
  error: () => 'Not uploaded',
};

const CHECK_ICON: Record<string, ReactElement | undefined> = {
  pass: <CheckCircle2 size={13} className="pe-ok" aria-hidden="true" />,
  warn: <AlertTriangle size={13} className="pe-warn" aria-hidden="true" />,
  fail: <XCircle size={13} className="pe-fail" aria-hidden="true" />,
  pending: <Clock size={13} className="pe-pend" aria-hidden="true" />,
  info: <Info size={13} className="pe-info" aria-hidden="true" />,
};

/**
 * What Anika read from each payslip, as a single column key and value list, then the income check.
 * Shown below the document list (AM-5). When the LLM service is down the API keeps the document as
 * `pending` and extracts it in the background; this polls until it's read.
 */
export function PayslipResults() {
  const { setField, assessment } = useApp();
  const { slips, remove, canRemove } = usePayslips();
  const income = assessment?.income;
  const pending = slips.some(p => p.status === 'pending' && p.documentId);

  useEffect(() => {
    if (!pending) return undefined;
    const id = setInterval(async () => {
      try {
        const docs = await listDocuments();
        const byId = new Map(docs.map(d => [d.documentId, d]));
        // A finished extraction changes the journey state, which re-runs the live estimate.
        setField('payslips', (prev = []) => prev.map(p => {
          const d = p.documentId ? byId.get(p.documentId) : undefined;
          return !d?.extraction || d.extraction.status === p.status ? p : payslipFromDocument(d);
        }));
        if (!docs.some(d => d.kind === 'payslips' && d.extraction?.status === 'pending')) finishUpload('payslips');
      } catch { /* offline: try again on the next tick */ }
    }, PENDING_POLL_MS);
    return () => clearInterval(id);
  }, [pending, setField]);

  if (!slips.length) return null;
  return (
    <section className="pe-results" aria-labelledby="pe-results-title">
      <h2 id="pe-results-title" className="pe-results-title"><Sparkles size={14} aria-hidden="true" /> What Anika read from your payslips</h2>
      {slips.map((p) => (
        <div key={p.id} className={cn('pe-slip', `pe-${p.status}`)}>
          <div className="pe-slip-head">
            <FileText size={14} aria-hidden="true" />
            <span className="pe-slip-name">{p.fileName}</span>
            <span className={cn('pe-badge', `pe-badge-${p.status}`)}>{(BADGE[p.status] ?? BADGE.error)(p)}</span>
            {(canRemove || !p.documentId) && (
              <button type="button" className="pe-remove" onClick={() => void remove(p.id)} aria-label={`Remove ${p.fileName}`}><Trash2 size={14} aria-hidden="true" /></button>
            )}
          </div>
          {p.status === 'extracted' ? (
            <dl className="pe-fields">
              {FIELD_ROWS.map(([k, label]) => (
                <div key={k} className="pe-field">
                  <dt>{label}</dt>
                  <dd>{fmtVal(k, p.fields?.[k])}</dd>
                </div>
              ))}
            </dl>
          ) : p.status === 'pending' ? (
            <div className="pe-note"><Clock size={12} aria-hidden="true" /> Anika can't read your payslip right now. It's saved, and she'll read it shortly. This page updates automatically.</div>
          ) : p.status === 'needs_review' ? (
            <div className="pe-note"><AlertTriangle size={12} aria-hidden="true" /> Anika couldn't read every detail{p.missing?.length ? ` (${p.missing.map(k => (FIELD_LABEL.get(k) ?? k).toLowerCase()).join(', ')})` : ''}. It's saved, and our team will check it. You can also upload a clearer copy.</div>
          ) : null}
          {p.warnings?.length > 0 && <div className={cn('pe-warnings', p.status === 'error' && 'pe-warnings-error')}>{p.warnings.join(' · ')}</div>}
        </div>
      ))}

      {income && income.status !== 'unverified' && (
        <div className={cn('pe-verify', `pe-verify-${income.status}`)}>
          <div className="pe-verify-head">
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {income.status === 'verified' && 'Your payslips match the income you told us'}
              {income.status === 'variance' && 'Your payslips mostly match the income you told us'}
              {income.status === 'mismatch' && "Your payslips don't match the income you told us"}
            </span>
          </div>
          <dl className="pe-verify-nums">
            <div><dt>You told us</dt><dd>{income.declaredWage ? `${aud(income.declaredWage)} a year` : 'Not entered'}</dd></div>
            <div><dt>Payslips show</dt><dd>{aud(income.verifiedAnnual)} a year</dd></div>
            <div><dt>Lenders will use</dt><dd>{aud(income.assessedAnnual)} a year</dd></div>
          </dl>
          <ul className="pe-checks">
            {income.checks.map(c => (
              <li key={c.id}>{CHECK_ICON[String(c.status)]}<span className="pe-check-lbl">{c.label}</span><span className="pe-check-det">{c.detail}</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
