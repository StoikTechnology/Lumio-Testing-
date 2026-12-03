import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import './Stepper.css';

export interface StepperProps {
  value?: number;
  onDecrement?: () => void;
  onIncrement?: () => void;
  /** When provided the value becomes an editable input. */
  onChange?: (value: number) => void;
  /** What the amount is, for screen readers (for example "Groceries"). */
  label?: string;
  id?: string;
}

/** A dollar amount with − / + buttons (44px targets) and an optional typed value. */
export function Stepper({ value, onDecrement, onIncrement, onChange, label = 'Amount', id }: StepperProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (raw: string | null) => {
    const n = parseInt(raw ?? '', 10);
    setDraft(null);
    onChange?.(isNaN(n) || n < 0 ? 0 : n);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^0-9]/g, '');
    setDraft(raw);
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n >= 0) onChange?.(n);
  };

  const handleDecrement = () => { setDraft(null); onDecrement?.(); };
  const handleIncrement = () => { setDraft(null); onIncrement?.(); };
  const shown = `$${(value || 0).toLocaleString('en-AU')}`;

  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="st-btn" onClick={handleDecrement} aria-label={`Less for ${label}`}><Minus size={16} aria-hidden="true" /></button>
      {onChange ? (
        <input
          id={id}
          className="st-input"
          inputMode="numeric"
          aria-label={label}
          value={draft !== null ? draft : shown}
          onChange={handleChange}
          onFocus={(e) => { setDraft(String(value || 0)); e.target.select(); }}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => e.key === 'Enter' && commit(draft)}
        />
      ) : (
        <span className="st-val" aria-live="polite">{shown}</span>
      )}
      <button type="button" className="st-btn" onClick={handleIncrement} aria-label={`More for ${label}`}><Plus size={16} aria-hidden="true" /></button>
    </div>
  );
}
