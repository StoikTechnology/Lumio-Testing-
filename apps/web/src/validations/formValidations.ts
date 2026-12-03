import { normaliseAustralianMobile, validateAustralianMobile } from '../utils/australianMobile';

/** A text input's value as validators receive it. */
type FieldValue = string | null | undefined;
/** Returns an error message, or null when valid. */
export type Validator = (val: FieldValue) => string | null;

export const validators = {
  required: (val: unknown): string | null => (!val || !String(val).trim()) ? 'Complete this field.' : null,
  email: (val: FieldValue): string | null => {
    if (!val) return 'Enter your email address.';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? null : 'Enter an email address like name@example.com.';
  },
  phone: (val: unknown): string | null => {
    return validateAustralianMobile(normaliseAustralianMobile(val));
  },
  genericPhone: (val: unknown): string | null => {
    if (!val || !String(val).trim()) return 'Enter a phone number.';
    const digits = String(val).replace(/\D/g, '');
    return digits.length >= 8 ? null : 'Enter a phone number with at least 8 digits.';
  },
  password: (val: FieldValue): string | null => {
    if (!val) return 'Enter a password.';
    if (val.length < 8) return 'Use at least 8 characters for your password.';
    return null;
  },
  dob: (val: FieldValue): string | null => {
    if (!val) return 'Enter your date of birth.';
    return /^\d{2}\/\d{2}\/\d{4}$/.test(val) ? null : 'Enter your date of birth as DD/MM/YYYY.';
  },
  positiveNumber: (val: unknown): string | null => {
    const n = Number(val);
    return (!val || isNaN(n) || n < 0) ? 'Enter a number of 0 or more.' : null;
  },
  numberInRange: (val: unknown, min?: number, max?: number, label = 'value'): string | null => {
    if (val === '' || val === null || val === undefined) return `Enter ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}.`;
    const n = Number(String(val).replace(/[$,%\s,]/g, ''));
    if (Number.isNaN(n)) return 'Use numbers only.';
    if (min !== undefined && n < min) return `The ${label} must be at least ${min}.`;
    if (max !== undefined && n > max) return `The ${label} can't be more than ${max}.`;
    return null;
  },
};

export function validateField(name: string, value: FieldValue): string | null {
  const rules: Partial<Record<string, Validator>> = {
    email: validators.email,
    mobile: validators.phone,
    password: validators.password,
    dob: validators.dob,
    firstName: validators.required,
    lastName: validators.required,
  };
  const rule = rules[name];
  return rule ? rule(value) : null;
}

export function sanitize(str: unknown): string {
  return String(str || '').replace(/[<>'"]/g, '');
}
