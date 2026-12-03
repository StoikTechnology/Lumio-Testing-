import { Children, cloneElement, isValidElement, useId } from 'react';
import type { ChangeEvent, CSSProperties, KeyboardEvent, MouseEventHandler, ReactElement, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';
import { FieldIdContext } from './fieldContext';
import './FormField.css';


export interface FormFieldProps {
  label?: ReactNode;
  /** One line under the control (format example, why we ask). */
  hint?: ReactNode;
  error?: ReactNode;
  /** Id of the control. Generated when omitted and given to a single child input / select / textarea. */
  htmlFor?: string;
  /** Marks the field as required (a star after the label). */
  required?: boolean;
  /**
   * "group" for a set of controls (chips, choice cards, radios): renders a fieldset with a legend
   * instead of a label. Use data-req on it so a blocked Continue can mark it.
   */
  as?: 'field' | 'group';
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Passed through (for example data-req for screenRequirements targets). */
  'data-req'?: string;
}

const LINKABLE = new Set(['input', 'select', 'textarea']);

/**
 * Labelled field (DS-15). Every input and select gets an accessible name: the label's htmlFor is
 * linked to the control's id, generated if needed. For a single native child the id is applied
 * automatically; custom controls (PhoneInput, MoneyInput, DateSelect, RangeSlider) read it through
 * useFieldId(). Hints and errors are linked with aria-describedby.
 */
export function FormField({ label, hint, error, htmlFor, required, as = 'field', children, className, style, ...rest }: FormFieldProps) {
  const auto = useId();
  const only = Children.count(children) === 1 && isValidElement(children) ? children as ReactElement<{ id?: string; 'aria-describedby'?: string }> : null;
  const id = htmlFor ?? only?.props.id ?? `f${auto.replace(/:/g, '')}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  const labelNode = label && <>{label}{required && <span className="req-star" aria-hidden="true">*</span>}</>;

  if (as === 'group') {
    return (
      <fieldset className={cn('fld', 'fld-group', className)} style={style} aria-describedby={describedBy} data-req={rest['data-req']}>
        {label && <legend className="fl">{labelNode}</legend>}
        {children}
        {hint && <span id={hintId} className="fl-hint">{hint}</span>}
        {error && <div id={errId} className="error-msg" role="alert">{error}</div>}
      </fieldset>
    );
  }

  const native = only && typeof only.type === 'string' && LINKABLE.has(only.type);
  const content = native
    ? cloneElement(only, { id, 'aria-describedby': [only.props['aria-describedby'], describedBy].filter(Boolean).join(' ') || undefined })
    : children;
  return (
    <div className={cn('fld', className)} style={style} data-req={rest['data-req']}>
      {label && <label className="fl" htmlFor={id}>{labelNode}</label>}
      <FieldIdContext.Provider value={{ id, describedBy }}>{content}</FieldIdContext.Provider>
      {hint && <span id={hintId} className="fl-hint">{hint}</span>}
      {error && <div id={errId} className="error-msg" role="alert">{error}</div>}
    </div>
  );
}

export interface RepayBoxProps {
  label?: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  rateLabel?: ReactNode;
}

export function RepayBox({ label, sub, value, rateLabel }: RepayBoxProps) {
  return (
    <div className="repay-box">
      <div>
        <div className="rb-label">{label}</div>
        <div className="rb-sub">{sub}</div>
      </div>
      <div>
        <div className="rb-val">{value}</div>
        <div className="rb-rate">{rateLabel}</div>
      </div>
    </div>
  );
}

export interface UploadZoneProps {
  done?: boolean;
  onMark?: MouseEventHandler<HTMLElement>;
  children?: ReactNode;
}

export function UploadZone({ done, onMark, children }: UploadZoneProps) {
  return (
    <button type="button" className={cn('upload-zone', done && 'done')} onClick={onMark}>
      {children}
    </button>
  );
}

export interface CheckItemProps {
  checked?: boolean;
  /** Called with no meaningful event; a real checkbox drives it (keyboard and screen readers work). */
  onToggle?: () => void;
  children?: ReactNode;
}

/**
 * A declaration or consent tick: a real checkbox inside a label, so the whole row is the tap target.
 * The visible box keeps the .check-box / .checked classes.
 */
export function CheckItem({ checked = false, onToggle, children }: CheckItemProps) {
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); onToggle?.(); } };
  return (
    <label className="check-item">
      <input type="checkbox" className="sr-only" checked={checked} onChange={(_e: ChangeEvent<HTMLInputElement>) => onToggle?.()} onKeyDown={onKey} />
      <span className={cn('check-box', checked && 'checked')} aria-hidden="true">
        {checked ? <Check size={12} strokeWidth={2.6} /> : null}
      </span>
      <span className="check-text">{children}</span>
    </label>
  );
}
