import { BadgeCheck, TrendingUp } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { cn } from '../../utils/cn';
import type { MarketLow } from '../../integrations/lumio/types';
import './RateCompare.css';

export interface LowestRateNoteProps {
  /** The API's line ("0.66% p.a. above today's lowest rate of 6.99% p.a." or "This is today's lowest rate"). */
  note: string | null | undefined;
  aboveLowest?: number | null;
  className?: string;
}

/** How an estimated rate compares with today's lowest rate on our panel (always next to the rate). */
export function LowestRateNote({ note, aboveLowest, className }: LowestRateNoteProps) {
  if (!note) return null;
  const lowest = aboveLowest === 0;
  const Icon = lowest ? BadgeCheck : TrendingUp;
  return (
    <span className={cn('rate-low', lowest && 'rate-low--best', className)}>
      <Icon size={12} aria-hidden="true" />
      <span>{note}</span>
    </span>
  );
}

/**
 * Anika on why a personal estimate can be above the lowest advertised rate (published rates, as at
 * the lender matrix's date). A native disclosure: keyboard and screen readers work, closed by default.
 */
export function MarketLowWhy({ low, className, open }: { low: MarketLow | null | undefined; className?: string; open?: boolean }) {
  if (!low) return null;
  return (
    <details className={cn('mlow', className)} open={open}>
      <summary>Why can my estimate be above today's lowest rate?</summary>
      <div className="mlow-body">
        <img src={anikaLogo} alt="" className="mlow-av" />
        <div>
          <p className="mlow-fact">{low.summary}</p>
          <p>{low.why}</p>
        </div>
      </div>
    </details>
  );
}
