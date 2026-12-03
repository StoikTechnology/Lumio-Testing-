import { useState } from 'react';
import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { AlertCircle, Smartphone } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useFieldId } from './fieldContext';
import { MOBILE_HINT, formatMobile, mobileError, toE164Mobile } from './phone';
import './PhoneInput.css';

export interface PhoneInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Any accepted form: 04…, +614…, 4… (stored values are E.164). */
  value: string | null | undefined;
  /** Receives E.164 (+614xxxxxxxx), or "" when cleared. */
  onChange: (e164: string) => void;
  /** Show the shared hint under the field (default true). */
  showHint?: boolean;
  /** Required for the error on blur (default true). */
  required?: boolean;
  /** Error from the screen (overrides the built in check). */
  error?: string | null;
}

/**
 * Australian mobile number (DS-19). Accepts 04…, +614… or 4…, normalises to E.164 and shows
 * 0412 345 678. One hint everywhere (MOBILE_HINT); the error appears on blur. Use inside a
 * FormField (it picks up the field's id) or pass `id`.
 */
export function PhoneInput({ value, onChange, showHint = true, required = true, error: external, id: idProp, className, onBlur, onFocus, ...rest }: PhoneInputProps) {
  const field = useFieldId();
  const id = idProp ?? field.id;
  const [draft, setDraft] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const own = touched ? mobileError(value, required) : null;
  const error = external ?? own;
  const hintId = id ? `${id}-hint` : undefined;
  const errId = id ? `${id}-error` : undefined;

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value.replace(/[^\d+\s()]/g, '');
    setDraft(text);
    onChange(toE164Mobile(text));
  };

  return (
    <div className="phone-field">
      <div className={cn('phone-input', error && 'phone-input--err')}>
        <Smartphone size={16} className="phone-input-ico" aria-hidden="true" />
        <input
          {...rest}
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={rest.placeholder ?? '0412 345 678'}
          className={cn('phone-input-el', className)}
          value={draft ?? formatMobile(value)}
          onChange={change}
          onFocus={e => { setDraft(formatMobile(value)); onFocus?.(e); }}
          onBlur={e => { setDraft(null); setTouched(true); onBlur?.(e); }}
          data-skip-validation="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={[field.describedBy, error ? errId : showHint ? hintId : undefined].filter(Boolean).join(' ') || undefined}
        />
      </div>
      {error
        ? <span id={errId} className="phone-input-error" role="alert"><AlertCircle size={13} aria-hidden="true" />{error}</span>
        : showHint && <span id={hintId} className="fl-hint">{MOBILE_HINT}</span>}
    </div>
  );
}
