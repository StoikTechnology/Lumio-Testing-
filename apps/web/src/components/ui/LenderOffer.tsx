import { useState } from 'react';
import { Check, ChevronDown, Star, ShieldCheck, FileText } from 'lucide-react';
import { LenderLogo } from './LenderCard';
import { LowestRateNote } from './RateCompare';
import { ADVANCE_HINT, ADVANCE_KEY_HINT, useChoiceAdvance } from '../forms/choiceAdvance';
import { aud } from '../../utils/format';
import { cn } from '../../utils/cn';
import { LIKELIHOOD_FILL } from '../../constants/likelihood';
import type { CustomerLikelihood } from '../../integrations/lumio/types';
import type { ReactNode } from 'react';
import './LenderCard.css';
import './LenderOffer.css';

/** A lender offer as rendered on the Lenders screen (the API's customer lender card). */
export interface LenderOfferView {
  displayName?: string | null;
  abbr: string;
  logo?: string | null;
  logoBg?: string | null;
  product?: string | null;
  weekly: number;
  /** Monthly repayment including account fees (the API's figure). */
  monthly?: number | null;
  term: ReactNode;
  /** "5 years (60 months)" */
  termLabel?: string | null;
  /** How the rate compares with today's lowest rate on our panel. */
  lowestNote?: string | null;
  aboveLowest?: number | null;
  balloon?: number | null;
  rate: ReactNode;
  comp: ReactNode;
  likelihood?: CustomerLikelihood | null;
  fitLabel?: string | null;
  documents?: string[] | null;
  brokerageNum?: number | null;
  estFeeNum?: number | null;
  monthlyFee: ReactNode;
  etFee: ReactNode;
  reasons?: string[] | null;
  anikaMessage: ReactNode;
  brokFee: ReactNode;
  estFee: ReactNode;
  principal: number;
  totalCost: number;
  extraRepayments: ReactNode;
}

export interface LenderOfferProps {
  offer: LenderOfferView;
  /** 1-based position in the shortlist */
  rank: number;
  selected?: boolean;
  onSelect?: () => void;
}

const RANK_LABEL: Record<number, string | undefined> = { 1: "Anika's top pick", 2: '2nd match', 3: '3rd match' };

/** Selectable lender offer: weekly repayment first, then rate, fees and likelihood. Double click (or Enter) chooses and continues. */
export function LenderOffer({ offer: o, rank, selected, onSelect }: LenderOfferProps) {
  const [open, setOpen] = useState(false);
  const advance = useChoiceAdvance();
  const weekly = Math.round(o.weekly);
  const upfront = (o.brokerageNum || 0) + (o.estFeeNum || 0);
  const lk = o.likelihood;
  const hintId = `lo-hint-${rank}`;

  return (
    <div className={`lo-card${selected ? ' on' : ''}${rank === 1 ? ' top' : ''}`}>
      <button type="button" role="radio" aria-checked={selected} className="lo-hit" onClick={onSelect}
        onDoubleClick={e => { if (!selected) onSelect?.(); advance?.(e.currentTarget); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!selected) onSelect?.(); advance?.(e.currentTarget); } }}
        title={ADVANCE_HINT} aria-describedby={hintId}
        aria-label={`Choose ${o.displayName}, estimated ${aud(weekly)} a week${o.monthly ? ` or ${aud(o.monthly)} a month` : ''} at ${o.rate}`} />
      <span id={hintId} className="sr-only">{ADVANCE_KEY_HINT}</span>
      <div className="lo-rank">{rank === 1 && <Star size={11} fill="currentColor" />} {RANK_LABEL[rank]}</div>

      <div className="lo-head">
        <LenderLogo src={o.logo} abbr={o.abbr} logoBg={o.logoBg} />
        <div>
          <div className="lo-name">{o.displayName}</div>
          <div className="lo-prod">{o.product?.split(' / ')[0]}</div>
        </div>
      </div>

      <div className="lo-hero">
        <div className="lo-amt"><span>$</span>{weekly.toLocaleString('en-AU')}<em> a week*</em></div>
        {o.monthly != null && <div className="lo-month">{aud(o.monthly)} a month*</div>}
        {o.balloon ? <div className="lo-sub">plus a {aud(o.balloon)} balloon payment at the end</div> : null}
      </div>

      <div className="lo-rates">
        <div><strong>{o.rate}</strong><span>interest rate p.a.*</span></div>
        <div><strong>{o.comp}</strong><span>comparison rate p.a.*</span></div>
      </div>
      <LowestRateNote note={o.lowestNote} aboveLowest={o.aboveLowest} className="lo-low" />

      {lk && (
        <div className="lo-like">
          <div className="lo-like-top"><span>Approval likelihood <em>(estimate)</em></span><b className={`lo-band-${lk.band}`}>{lk.label}</b></div>
          <div className="lo-bar"><i className={`lo-bg-${lk.band}`} style={{ width: `${LIKELIHOOD_FILL[lk.band]}%` }} /></div>
        </div>
      )}

      <ul className="lo-facts">
        <li><span>Term</span><b>{o.termLabel ?? <>{o.term} months</>}</b></li>
        <li><span>Upfront fees</span><b>{aud(upfront)}</b></li>
        <li><span>Monthly fee</span><b>{o.monthlyFee}</b></li>
        <li><span>Early payout fee</span><b>{o.etFee}</b></li>
      </ul>

      {(o.reasons?.length ?? 0) > 0 && (
        <ul className="lo-why">
          {o.reasons?.slice(0, 2).map(r => <li key={r}><ShieldCheck size={12} />{r}</li>)}
        </ul>
      )}

      <button type="button" className="lo-more" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {open ? 'Hide details' : 'Why Anika picked this'} <ChevronDown size={13} className={cn('lo-chev', open && 'on')} />
      </button>
      {open && (
        <div className="lo-detail">
          <p>{o.anikaMessage}</p>
          {o.fitLabel && <p className="lo-fit">{o.fitLabel} with {o.displayName}'s published lending policy.</p>}
          {(o.documents?.length ?? 0) > 0 && (
            <div className="lo-docs">
              <span>Documents you'll need</span>
              <ul>{o.documents?.map(d => <li key={d}><FileText size={12} />{d}</li>)}</ul>
            </div>
          )}
          <ul className="lo-facts">
            <li><span>Brokerage fee (added to the loan)</span><b>{o.brokFee}</b></li>
            <li><span>Lender establishment fee</span><b>{o.estFee}</b></li>
            <li><span>Amount borrowed, including fees</span><b>{aud(o.principal)}</b></li>
            <li><span>Estimated total repayments</span><b>{aud(o.totalCost)}</b></li>
            <li><span>Extra repayments</span><b>{o.extraRepayments}</b></li>
          </ul>
        </div>
      )}

      {/* One way to choose (PF-12): the whole card is the radio; this bottom bar only shows the state. */}
      <div className={`lo-cta${selected ? ' on' : ''}`} aria-hidden="true">{selected ? <><Check size={14} /> Chosen</> : `Choose ${o.displayName}`}</div>
    </div>
  );
}
