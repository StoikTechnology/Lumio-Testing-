import type { CSSProperties, MouseEventHandler, ReactNode } from 'react';
import { cn } from '../../utils/cn';
import './Chip.css';

export interface ChipsProps {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Accessible name of the set (usually the field label). */
  label?: string;
  'data-req'?: string;
}

export interface ChipProps {
  children?: ReactNode;
  selected?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
}

export function Chips({ children, className, style, label, ...rest }: ChipsProps) {
  return <div className={cn('chips', className)} style={style} role="group" aria-label={label} data-req={rest['data-req']}>{children}</div>;
}

/** A toggle chip: a real button with aria-pressed. One min-height everywhere (DS-23). */
export function Chip({ children, selected = false, onClick, disabled, style, className }: ChipProps) {
  return (
    <button
      type="button"
      className={cn('chip', selected && 'on', disabled && 'disabled', className)}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      style={style}
    >
      {children}
    </button>
  );
}
