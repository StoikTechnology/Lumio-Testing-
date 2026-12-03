import { createContext, useContext, useId } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';
import { ADVANCE_HINT, ADVANCE_KEY_HINT, useChoiceAdvance } from './choiceAdvance';
import './ChoiceCard.css';

/** Radio group name shared by the cards in a ChoiceGrid (arrow keys move between them). */
const GroupName = createContext<string | undefined>(undefined);

export interface ChoiceGridProps {
  cols?: number;
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  /** Accessible name of the group (usually the card title above it). */
  label?: string;
  /** Checkbox cards (several can be chosen). Default: radio (one). */
  multiple?: boolean;
  'data-req'?: string;
}

/**
 * A grid of ChoiceCards. Renders role="radiogroup" (or "group" with `multiple`) and gives the
 * cards a shared input name.
 */
export function ChoiceGrid({ cols = 2, children, style, className, label, multiple = false, ...rest }: ChoiceGridProps) {
  const name = useId();
  return (
    <div className={cn(`choice-grid-${cols}`, className)} style={style} role={multiple ? 'group' : 'radiogroup'} aria-label={label} data-req={rest['data-req']}>
      <GroupName.Provider value={multiple ? undefined : name}>{children}</GroupName.Provider>
    </div>
  );
}

export interface ChoiceCardProps {
  icon?: ReactNode;
  title?: ReactNode;
  desc?: ReactNode;
  selected?: boolean;
  /** Called when the card is chosen (and, for `multiple`, when it is cleared). */
  onClick?: () => void;
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  disabled?: boolean;
  /** A checkbox card (toggles) instead of a radio card. */
  multiple?: boolean;
  /** Radio group name (ChoiceGrid provides one). */
  name?: string;
  /** Enter on the focused card. Default for a single choice card: choose and continue (like a double click). */
  onEnter?: () => void;
  /** Double click (or Enter) chooses and continues. Default true for single choice cards; never for `multiple`. */
  advance?: boolean;
}

/**
 * A card that is a real radio (or checkbox) input wrapped in a label (DS-14): the whole card is
 * the tap target, keyboard and screen readers work, and the ring becomes a check when chosen.
 * Never put buttons or links inside a ChoiceCard: put secondary actions next to it.
 */
export function ChoiceCard({ icon, title, desc, selected = false, onClick, children, style, className, disabled, multiple = false, name, onEnter, advance = true }: ChoiceCardProps) {
  const group = useContext(GroupName);
  const hintId = useId();
  const choose = useChoiceAdvance(!multiple && advance && !disabled);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!selected || multiple) onClick?.();
    if (onEnter) onEnter();
    else choose?.(e.currentTarget.closest('label'));
  };
  // Multi select cards never move on: a double click is two toggles.
  const onDouble = choose ? (e: MouseEvent<HTMLLabelElement>) => { if (!selected) onClick?.(); choose(e.currentTarget); } : undefined;
  return (
    <label className={cn('choice-card', selected && 'on', disabled && 'disabled', className)} style={style}
      onDoubleClick={onDouble} title={choose ? ADVANCE_HINT : undefined}>
      <input
        type={multiple ? 'checkbox' : 'radio'}
        className="sr-only"
        name={multiple ? undefined : name ?? group}
        checked={selected}
        disabled={disabled}
        onChange={() => onClick?.()}
        onKeyDown={onKey}
        aria-describedby={choose ? hintId : undefined}
      />
      {choose && <span id={hintId} className="sr-only">{ADVANCE_KEY_HINT}</span>}
      <span className="cc-check" aria-hidden="true"><Check size={11} strokeWidth={2.5} /></span>
      {icon && <span className="cc-icon">{icon}</span>}
      {title && <span className="cc-title">{title}</span>}
      {desc && <span className="cc-desc">{desc}</span>}
      {children}
    </label>
  );
}

export interface CondCardProps {
  icon?: ReactNode;
  title?: ReactNode;
  desc?: ReactNode;
  badge?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  name?: string;
}

/** Condition card (new / used / demo): a ChoiceCard with a large icon and a badge. */
export function CondCard({ icon, title, desc, badge, selected = false, onClick, name }: CondCardProps) {
  const group = useContext(GroupName);
  const hintId = useId();
  const choose = useChoiceAdvance(true);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!selected) onClick?.();
    choose?.(e.currentTarget.closest('label'));
  };
  return (
    <label className={cn('cond-card', selected && 'on')} title={choose ? ADVANCE_HINT : undefined}
      onDoubleClick={choose ? e => { if (!selected) onClick?.(); choose(e.currentTarget); } : undefined}>
      <input type="radio" className="sr-only" name={name ?? group} checked={selected} onChange={() => onClick?.()}
        onKeyDown={onKey} aria-describedby={choose ? hintId : undefined} />
      {choose && <span id={hintId} className="sr-only">{ADVANCE_KEY_HINT}</span>}
      <span className="cc-check" aria-hidden="true"><Check size={11} strokeWidth={2.5} /></span>
      {icon && <span className="cc-icon cc-icon--lg">{icon}</span>}
      {title && <span className="cc-title">{title}</span>}
      {desc && <span className="cc-desc">{desc}</span>}
      {badge && <span className="cc-badge">{badge}</span>}
    </label>
  );
}

/** Groups CondCards as one radio group. */
export function CondGrid({ children, label, className }: { children?: ReactNode; label?: string; className?: string }) {
  const name = useId();
  return <div className={cn('cond-grid', className)} role="radiogroup" aria-label={label}><GroupName.Provider value={name}>{children}</GroupName.Provider></div>;
}
