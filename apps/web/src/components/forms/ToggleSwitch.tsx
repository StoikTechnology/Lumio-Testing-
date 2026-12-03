import type { MouseEventHandler } from 'react';
import { cn } from '../../utils/cn';
import './ToggleSwitch.css';

export interface ToggleSwitchProps {
  on?: boolean;
  onToggle?: MouseEventHandler<HTMLButtonElement>;
  /** Accessible name when the switch isn't inside a <label> with text. */
  label?: string;
  id?: string;
  disabled?: boolean;
}

/** On / off switch: a real button with role="switch" (keyboard, screen readers). */
export function ToggleSwitch({ on = false, onToggle, label, id, disabled }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={cn('sw', on && 'on')}
      onClick={onToggle}
    />
  );
}
