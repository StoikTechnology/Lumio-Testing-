import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import './StatTile.css';

export type StatTone = 'neutral' | 'positive' | 'negative' | 'warning';

export interface StatTileProps {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  /**
   * Colour only when the value means something (DS-22): positive for good news, negative for an
   * amount that counts against the customer (and is above zero), warning for a caution.
   * Totals and counts stay neutral.
   */
  tone?: StatTone;
}

/** One neutral stat tile (label, figure, note). */
export function StatTile({ label, value, note, tone = 'neutral' }: StatTileProps) {
  return (
    <div className={cn('stat-tile', `stat-tile--${tone}`)}>
      <div className="stat-tile-lbl">{label}</div>
      <div className="stat-tile-val">{value}</div>
      {note && <div className="stat-tile-note">{note}</div>}
    </div>
  );
}

/** A row of StatTiles (3 across on desktop, 1 on phone). */
export function StatTiles({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={cn('stat-tiles', className)}>{children}</div>;
}
