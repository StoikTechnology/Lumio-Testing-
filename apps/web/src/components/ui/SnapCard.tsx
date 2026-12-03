import { ChevronRight } from 'lucide-react';
import { IconBadge } from '../common/IconBadge';
import type { ReactNode } from 'react';
import './SnapCard.css';

/** One summary row: [label, value, tone class?]. */
export type SnapCardField = readonly (ReactNode | undefined)[];

export interface SnapCardProps {
  id?: string;
  /** lucide icon name */
  icon?: string;
  title?: string;
  sub?: ReactNode;
  fields: readonly SnapCardField[];
  /** The whole head row is the link to that step (PF-11). */
  onEdit?: () => void;
  /** Answers still needed on that step (from the screen rules). No badge when nothing is missing. */
  missing?: number;
  /** Accepted for call-site compatibility (the details always show). */
  open?: boolean;
  onToggle?: () => void;
}

/** A section of the Final summary: one row that links to its step, and the answers under it. */
export function SnapCard({ icon, title, sub, fields, onEdit, missing = 0 }: SnapCardProps) {
  const head = (
    <>
      <span className="snap-head-left">
        <IconBadge name={icon} iconSize={18} />
        <span className="snap-head-text">
          <span className="snap-h-title">{title}</span>
          <span className="snap-h-sub">{sub}</span>
        </span>
      </span>
      <span className="snap-head-right">
        {missing > 0 && <span className="badge badge-yellow">{missing === 1 ? '1 answer needed' : `${missing} answers needed`}</span>}
        {onEdit && <span className="snap-edit">Change</span>}
        {onEdit && <ChevronRight size={16} className="snap-chev" aria-hidden="true" />}
      </span>
    </>
  );
  return (
    <section className="snap-card" aria-label={title}>
      {onEdit
        ? <button type="button" className="snap-head snap-link" onClick={onEdit} aria-label={`Change ${(title ?? '').toLowerCase()}`}>{head}</button>
        : <div className="snap-head">{head}</div>}
      {fields.length > 0 && (
        <div className="snap-body">
          <dl className="snap-grid">
            {fields.map(([key, val, color], i) => (
              <div key={i} className="sf">
                <dt className="sf-lbl">{key}</dt>
                <dd className={`sf-val ${color || ''}`}>{val}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
