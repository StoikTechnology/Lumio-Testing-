import { useState, useEffect } from 'react';
import { Button } from '../common/Button';
import { Star, ChevronDown, ArrowRight } from 'lucide-react';
import { Badge } from '../common/Badge';
import { AnikaPanel } from '../common/AnikaPanel';
import { useApp } from '../../context/AppContext';
import { cn } from '../../utils/cn';
import type { ReactNode } from 'react';
import logoFiles from 'virtual:lender-logos';
import './LenderCard.css';

export type LenderCardFrequency = 'monthly' | 'fortnightly' | 'weekly';

/** Estimated approval likelihood band shown on lender cards / offers. */
export interface LikelihoodView {
  band: string;
  label: string;
  pct: number;
}

/**
 * The lender card view model the API's engines produce (app/engine/assess.py to_card; types/assessment.ts LenderCard).
 * Declared structurally here so the UI only depends on the fields it renders.
 */
export interface LenderCardView {
  name: string;
  displayName?: string | null;
  abbr: string;
  logo?: string | null;
  logoBg?: string | null;
  rate: ReactNode;
  comp: ReactNode;
  best?: boolean;
  etFee: string;
  estFee: string;
  brokFee: string;
  monthlyFee: string;
  totalRepayNum: number;
  types: string[];
  approval: number;
  approvalMode?: string;
  likelihood?: LikelihoodView | null;
  sla: ReactNode;
  loanTerm?: ReactNode;
  extraRepayments: ReactNode;
  capacityNote: ReactNode;
  conductNote: ReactNode;
  stabilityNote: ReactNode;
  anikaMessage: string;
  brokerageNote?: string | null;
  rateFlex: number;
  predictedRate?: number | null;
}

export interface LenderLogoProps {
  src?: string | null;
  abbr: string;
  logoBg?: string | null;
}

export interface LenderCardProps {
  lender: LenderCardView;
  frequency?: LenderCardFrequency;
}

interface InfoRowProps {
  label: ReactNode;
  value: ReactNode;
  valCls?: string;
  last?: boolean;
}

const FREQ_TEXT: Record<LenderCardFrequency, string> = {
  monthly:     'per month',
  fortnightly: 'per fortnight',
  weekly:      'per week',
};

/* ─── Lender logo: the real file when it's in public/lender-logos, else one monogram per lender ─── */
const LOGO_FILES = new Set(logoFiles);

/** "FMC-V" (a product of Firstmac) → "FMC": every product from one lender gets the same mark (DS-21). */
const lenderMonogram = (abbr: string): string => abbr.split('-')[0].slice(0, 3);

export function LenderLogo({ src, abbr, logoBg }: LenderLogoProps) {
  const [errored, setErrored] = useState(false);
  const file = src ? src.split('/').pop() ?? '' : '';
  if (src && LOGO_FILES.has(file) && !errored) {
    return (
      <div className="lc-logo lc-logo-real" aria-hidden="true">
        <img
          src={`${import.meta.env.BASE_URL}${src.replace(/^\//, '')}`}
          alt=""
          className="lc-logo-img"
          onError={() => setErrored(true)}
          loading="lazy"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <div className="lc-logo lc-logo-mono" style={logoBg ? { background: logoBg } : undefined} aria-hidden="true">
      {lenderMonogram(abbr)}
    </div>
  );
}

function InfoRow({ label, value, valCls = '', last }: InfoRowProps) {
  return (
    <div className={`lc-info-row${last ? ' lc-info-last' : ''}`}>
      <span className="lc-info-lbl">{label}</span>
      <span className={`lc-info-val ${valCls}`}>{value}</span>
    </div>
  );
}

export function LenderCard({ lender, frequency = 'monthly' }: LenderCardProps) {
  const { next, state } = useApp();
  const [open,       setOpen]       = useState(false);
  const [panelKey,   setPanelKey]   = useState(0);
  const [notesPhase, setNotesPhase] = useState(-1);

  const {
    name, displayName, abbr, logo, logoBg, rate, comp, best,
    etFee, estFee, brokFee, monthlyFee, totalRepayNum,
    types, approval, sla,
    loanTerm, extraRepayments,
    capacityNote, conductNote, stabilityNote,
    anikaMessage, brokerageNote, rateFlex, predictedRate,
  } = lender;

  const shortName = displayName ?? name;
  const notes = [capacityNote, conductNote, stabilityNote];

  /* On open: remount Anika panel fresh, schedule sequential note reveal */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPanelKey(k => k + 1);
    else setNotesPhase(-1);
  }

  useEffect(() => {
    if (open) {
      // Notes appear after Anika finishes typing (~500ms thinking + ~165 chars × 10ms = ~2150ms)
      const t = setTimeout(() => setNotesPhase(0), 2400);
      return () => clearTimeout(t);
    }
  }, [open]);

  /* Step each note in one by one */
  useEffect(() => {
    if (notesPhase < 0 || notesPhase >= notes.length) return;
    const t = setTimeout(() => setNotesPhase(p => p + 1), 280);
    return () => clearTimeout(t);
  }, [notesPhase, notes.length]);

  const repayNum = {
    monthly:     totalRepayNum,
    fortnightly: Math.round(totalRepayNum * 12 / 26),
    weekly:      Math.round(totalRepayNum * 12 / 52),
  }[frequency];

  const etGreen  = etFee.includes('$0');
  const estGreen = estFee === '$0';
  const feeGreen = monthlyFee === '$0';

  const fitMode       = lender.approvalMode === 'fit';   // Lender Metrix: policy fit, not approval probability
  const approvalHigh  = fitMode ? approval >= 60 : approval >= 85;
  const approvalMid   = fitMode ? approval >= 40 : approval >= 75;
  const approvalColor = approvalHigh ? 'var(--green)' : approvalMid ? 'var(--hover)' : 'var(--yellow)';
  const approvalBg    = approvalHigh ? 'var(--green)' : 'var(--accentg)';
  const approvalLabel = approvalHigh ? 'High'         : approvalMid ? 'Good'         : 'Moderate';

  return (
    <div className={`lender-card${best ? ' best' : ''}`}>

      {/* ── Header ── */}
      <div className="lc-header">
        <LenderLogo src={logo} abbr={abbr} logoBg={logoBg} />
        <div className="lc-header-body">
          <div className="lc-name-row">
            <div className="lc-name">{shortName}</div>
            {best && (
              <div className="lc-best-badge">
                <Badge variant="green">
                  <Star size={9} fill="currentColor" /> Best match
                </Badge>
              </div>
            )}
          </div>
          <div className="lc-types">
            {types.map(t => (
              <span key={t} className={`type-pill ${t === 'Fixed' ? 'type-fixed' : 'type-variable'}`}>{t}</span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Repayment hero ── */}
      <div className="lc-repay">
        <div className="lc-repay-freq">{FREQ_TEXT[frequency]}</div>
        <div className="lc-repay-amount">
          <span className="lc-repay-curr">$</span>
          <span className="lc-repay-num">{repayNum.toLocaleString()}</span>
        </div>
        <div className="lc-repay-meta">Estimate, including known fees and charges</div>
      </div>

      {/* ── Rate chips ── */}
      <div className="lc-chips">
        <div className="lc-chip">
          <div className="lc-chip-val">{rate}</div>
          <div className="lc-chip-lbl">Interest rate p.a.</div>
          {rateFlex > 0 && <div className="lc-chip-flex">Includes a {rateFlex.toFixed(2)}% discount</div>}
        </div>
        <div className="lc-chip-sep" />
        <div className="lc-chip">
          <div className="lc-chip-val lc-chip-muted">{comp}</div>
          <div className="lc-chip-lbl">Comparison rate p.a.</div>
        </div>
        <div className="lc-chip-sep" />
        <div className="lc-chip">
          <div className="lc-chip-val lc-chip-sm lc-chip-muted">{sla}</div>
          <div className="lc-chip-lbl">Decision time</div>
        </div>
      </div>

      {/* ── Fee & loan info ── */}
      <div className="lc-info">
        {brokerageNote && <InfoRow label="Brokerage fee" value={`${brokFee} (${brokerageNote})`} valCls="val-yellow" />}
        <InfoRow label="Monthly fee"       value={monthlyFee}      valCls={feeGreen ? 'val-green' : 'val-yellow'} />
        <InfoRow label="Establishment fee" value={estFee}          valCls={estGreen ? 'val-green' : 'val-yellow'} />
        <InfoRow label="Early exit fee"    value={etFee}           valCls={etGreen  ? 'val-green' : 'val-amber'}  />
        <InfoRow label="Extra repayments"  value={extraRepayments}                                                 />
        <InfoRow label="Loan term"         value={loanTerm ?? (state.loanTerm ? `${state.loanTerm} months` : 'Not set')} last />
      </div>

      {/* ── Brokerage transparency strip ── */}
      <div className="lc-brok">
        <span className="lc-brok-dot" />
        <span>Brokerage fee: <strong>{brokFee}</strong>{brokerageNote ? `, ${brokerageNote}` : ''}. It's included in the repayment and comparison rate, and set out in our Credit Guide.{predictedRate && rateFlex > 0 ? ` Your rate has been reduced from ${predictedRate.toFixed(2)}% p.a.` : ''}</span>
      </div>

      {/* ── Approval confidence ── */}
      <div className="lc-approval">
        <div className="lca-row">
          <span className="lca-label">{fitMode ? "Fit with the lender's rules" : 'Estimated approval confidence'}</span>
          <div className="lca-right">
            <span className="lca-badge" style={{ color: approvalColor, borderColor: `${approvalColor}66`, background: `${approvalColor}18` }}>
              {approvalLabel}
            </span>
            <span className="lca-pct" style={{ color: approvalColor }}>{approval}{fitMode ? '/100' : '%'}</span>
          </div>
        </div>
        <div className="lca-bar">
          <div className="lca-fill" style={{ width: `${approval}%`, background: approvalBg }} />
        </div>
        {lender.likelihood && (
          <div className="lca-row lca-row-est">
            <span className="lca-label">Approval likelihood <em>(estimate)</em></span>
            <span className={cn('lca-est', `lca-est-${lender.likelihood.band}`)}>{lender.likelihood.label} · about {lender.likelihood.pct}%</span>
          </div>
        )}
        {fitMode && <div className="lca-note">Fit with the lender's rules shows how many of their published rules we've confirmed you meet. Approval likelihood is Anika's estimate based on that fit, your overall profile and how complete your application is. It isn't a lender decision.</div>}
      </div>

      {/* ── CTA + toggle ── */}
      <div className="lc-cta">
        <Button variant={best ? 'primary' : 'secondary'} iconRight={ArrowRight} className="lc-apply" onClick={next}>
          Apply with {shortName}
        </Button>
        <button className="lc-toggle" onClick={() => setOpen(p => !p)}>
          <span>{open ? 'Show less' : 'Show more'}</span>
          <ChevronDown size={14} className={`lc-chevron${open ? ' open' : ''}`} />
        </button>
      </div>

      {/* ── Expandable: Anika AI insight + Assessment notes ── */}
      <div className={`lc-expand${open ? ' open' : ''}`}>
        <div className="lc-expand-inner">

          {/* Anika AI — embedded panel, stripped of standalone-card shell */}
          <div className="lc-anika-wrap">
            <AnikaPanel
              key={panelKey}
              message={anikaMessage}
              thinkingMs={500}
              charSpeed={10}
            />
          </div>

          {/* Assessment notes — sequential fade-in after Anika finishes */}
          <div className="lc-section lc-section-last">
            <div
              className="lc-section-head"
              style={{ opacity: notesPhase >= 0 ? 1 : 0, transition: 'opacity 0.2s ease' }}
            >
              Assessment notes
            </div>
            {notes.map((note, j) => (
              <div
                key={j}
                className={`lc-note${j === notes.length - 1 ? ' lc-note-last' : ''}`}
                style={{ opacity: notesPhase > j ? 1 : 0, transition: 'opacity 0.3s ease' }}
              >
                {note}
              </div>
            ))}
          </div>

        </div>
      </div>

    </div>
  );
}
