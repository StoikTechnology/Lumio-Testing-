import { useState } from 'react';
import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';
import { useFieldId } from './fieldContext';
import './PhoneInput.css';

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'prefix'> {
  value: string | number | null | undefined;
  /** Receives a plain number string ("12500", "-3000" or "" when cleared). */
  onChange: (value: string) => void;
  /** Allow amounts below zero (a loss). Adds a Profit / Loss toggle, since phone keypads have no minus key. */
  allowNegative?: boolean;
  /** Labels for the sign toggle (default Profit / Loss). */
  signLabels?: [positive: string, negative: string];
  /** Allow cents (default false: whole dollars). */
  decimals?: boolean;
}

const clean = (s: string, decimals: boolean): string => {
  const neg = s.trim().startsWith('-');
  let body = s.replace(decimals ? /[^\d.]/g : /[^\d]/g, '');
  if (decimals) { const [a, ...b] = body.split('.'); body = b.length ? `${a}.${b.join('').slice(0, 2)}` : a; }
  return body ? `${neg ? '-' : ''}${body}` : '';
};

const format = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return String(v);
  return Math.abs(n).toLocaleString('en-AU', { maximumFractionDigits: 2 });
};

/**
 * Dollar amount (DS-25): $ prefix, thousands separators on blur, a decimal keypad on phones, and
 * an optional Profit / Loss toggle for amounts that can be negative. Use inside a FormField.
 */
export function MoneyInput({ value, onChange, allowNegative = false, signLabels = ['Profit', 'Loss'], decimals = false, id: idProp, className, onFocus, onBlur, ...rest }: MoneyInputProps) {
  const field = useFieldId();
  const id = idProp ?? field.id;
  const [draft, setDraft] = useState<string | null>(null);
  const raw = value === null || value === undefined ? '' : String(value);
  const negative = allowNegative && raw.trim().startsWith('-');

  const emit = (body: string, neg: boolean) => {
    const digits = body.replace(/^-/, '');
    onChange(digits ? `${neg && allowNegative ? '-' : ''}${digits}` : '');
  };

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    const text = clean(e.target.value, decimals);
    setDraft(text.replace(/^-/, ''));
    emit(text, negative || (allowNegative && text.startsWith('-')));
  };

  return (
    <div className="money-field">
      <div className={cn('money-input', negative && 'money-input--neg')}>
        <span className="money-input-prefix" aria-hidden="true">{negative ? '−$' : '$'}</span>
        <input
          {...rest}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={cn('money-input-el', className)}
          value={draft ?? format(raw)}
          onChange={change}
          onFocus={e => { setDraft(raw.replace(/^-/, '')); onFocus?.(e); }}
          onBlur={e => { setDraft(null); onBlur?.(e); }}
          aria-describedby={[field.describedBy, rest['aria-describedby']].filter(Boolean).join(' ') || undefined}
        />
      </div>
      {allowNegative && (
        <div className="money-sign" role="group" aria-label="Profit or loss">
          <button type="button" aria-pressed={!negative} onClick={() => emit(raw, false)}>{signLabels[0]}</button>
          <button type="button" aria-pressed={negative} onClick={() => emit(raw, true)}>{signLabels[1]}</button>
        </div>
      )}
    </div>
  );
}
