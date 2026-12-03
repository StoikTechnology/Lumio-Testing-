import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { validators } from '../../validations/formValidations';

const SKIP_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** A form control the layer validates (input, select, textarea or the DateSelect trigger button). */
type FieldControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

const OPTIONAL_RE = /\b(optional|prefer not|if applicable)\b/i;
const MONEY_RE = /\b(amount|balance|repayment|repayments|income|salary|rent|rental|value|deposit|limit|borrowed|expense|expenses)\b/i;

function getFieldWrap(control: FieldControl): Element | null {
  return control.closest('.fld, .ca-field, .al-field, .rent-field, .rego-field, .sc-field, .cb-field') ||
    control.parentElement;
}

function getLabel(control: FieldControl): string {
  const wrap = getFieldWrap(control);
  const explicit = control.id
    ? document.querySelector(`label[for="${CSS.escape(control.id)}"]`)?.textContent
    : '';
  const local = wrap?.querySelector('label, .fl')?.textContent ?? '';
  return (explicit || local || control.getAttribute('aria-label') || control.name || control.id || '').trim();
}

function getValidationTarget(control: FieldControl): Element {
  return control.closest('.ca-phone-control, .profile-phone-control, .ca-inp-wrap, .dp__trigger') ||
    control;
}

function normaliseNumeric(value: string): string {
  return String(value || '').replace(/[$,%\s,]/g, '');
}

function isEmptyValue(control: FieldControl): boolean {
  if (control.tagName === 'SELECT') return !control.value;
  return !String(control.value || '').trim();
}

function shouldSkipControl(control: FieldControl | null): boolean {
  if (!control || !control.matches('input, select, textarea, button.dp__trigger')) return true;
  if (control.disabled || ('readOnly' in control && control.readOnly)) return true;
  if (control.dataset.skipValidation === 'true') return true;
  if (control.closest('[data-skip-validation="true"]')) return true;
  if (control.matches('button.dp__trigger')) return false;
  return SKIP_TYPES.has((control.type || '').toLowerCase());
}

function validateControl(control: FieldControl): string | null {
  const label = getLabel(control);
  const labelLc = label.toLowerCase();
  const type = (control.type || '').toLowerCase();
  const optional = OPTIONAL_RE.test(label) || control.dataset.optional === 'true';
  const value = control.value ?? '';

  if (control.matches('button.dp__trigger')) {
    return control.classList.contains('dp__trigger--set') ? null : 'Choose a date.';
  }

  if (optional && isEmptyValue(control)) return null;

  if (type === 'email' || labelLc.includes('email')) {
    return validators.email(value);
  }

  if (labelLc.includes('mobile')) {
    return validators.phone(value);
  }

  if (type === 'tel' || labelLc.includes('phone')) {
    return validators.genericPhone(value);
  }

  if (type === 'password' || labelLc.includes('password')) {
    return validators.password(value);
  }

  if (control.tagName === 'SELECT') {
    return isEmptyValue(control) ? 'Choose an option.' : null;
  }

  if (type === 'number' || labelLc.includes('year') || labelLc.includes('month') || labelLc.includes('people')) {
    if (labelLc.includes('month')) return validators.numberInRange(value, 0, 11, 'month');
    if (labelLc.includes('people')) return validators.numberInRange(value, 1, undefined, 'number of people');
    return validators.numberInRange(value, 0, undefined, 'number');
  }

  if (labelLc.includes('rate') || labelLc.includes('percent') || labelLc.includes('%')) {
    return validators.numberInRange(normaliseNumeric(value), 0, 100, 'percentage');
  }

  if (MONEY_RE.test(label)) {
    return validators.numberInRange(normaliseNumeric(value), 0, undefined, 'amount');
  }

  return validators.required(value);
}

function setControlError(control: FieldControl, message: string | null) {
  const wrap = getFieldWrap(control);
  const target = getValidationTarget(control);
  const existing = wrap?.querySelector(':scope > .field-validation-error');

  target.classList.toggle('field-invalid', Boolean(message));
  control.classList.toggle('error', Boolean(message));
  control.setAttribute('aria-invalid', message ? 'true' : 'false');

  if (!wrap) return;

  if (!message) {
    existing?.remove();
    return;
  }

  const id = control.id || control.name || `field-${Math.random().toString(36).slice(2)}`;
  const errorId = `${id}-validation-error`;
  control.setAttribute('aria-describedby', errorId);

  const errorNode = existing ?? document.createElement('div');
  errorNode.id = errorId;
  errorNode.className = 'field-validation-error';
  errorNode.setAttribute('role', 'alert');
  errorNode.textContent = message;

  if (!existing) wrap.appendChild(errorNode);
}

let autoId = 0;

/**
 * Safety net for DS-15: links a field's visible label to its control when a screen hasn't
 * (".fld" with one "label.fl" and one input / select / textarea, neither linked). New code should
 * use <FormField>, which links them itself. Runs on mount and whenever the screen's DOM changes.
 */
function linkLabels(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.fld').forEach(fld => {
    const label = fld.querySelector<HTMLLabelElement>(':scope > label.fl, :scope > .fl-row > label.fl');
    if (!label || label.htmlFor) return;
    const controls = fld.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea');
    if (controls.length !== 1) return;
    const control = controls[0];
    if (control.getAttribute('aria-label') || control.getAttribute('aria-labelledby')) return;
    if (!control.id) control.id = `fld-auto-${++autoId}`;
    label.htmlFor = control.id;
  });
}

export interface FormValidationLayerProps {
  children?: ReactNode;
}

export function FormValidationLayer({ children }: FormValidationLayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const runValidation = (control: FieldControl | null) => {
      if (!control || shouldSkipControl(control)) return;
      setControlError(control, validateControl(control));
    };

    const handleFocusOut = (event: FocusEvent) => {
      const control = event.target as FieldControl | null;
      window.requestAnimationFrame(() => runValidation(control));
    };

    const handleInput = (event: Event) => {
      const control = event.target as FieldControl | null;
      if (!control || shouldSkipControl(control)) return;
      const target = getValidationTarget(control);
      if (target.classList.contains('field-invalid') || control.classList.contains('error')) {
        runValidation(control);
      }
    };

    linkLabels(root);
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => linkLabels(root));
    });
    observer.observe(root, { childList: true, subtree: true });

    root.addEventListener('focusout', handleFocusOut);
    root.addEventListener('input', handleInput);
    root.addEventListener('change', handleInput);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      root.removeEventListener('focusout', handleFocusOut);
      root.removeEventListener('input', handleInput);
      root.removeEventListener('change', handleInput);
    };
  }, []);

  return <div ref={rootRef}>{children}</div>;
}
