import { useRef, useState } from 'react';
import type { ChangeEvent, FocusEvent, KeyboardEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import type { DateLike } from '../../types/journey';
import { MIN_APPLICANT_AGE } from '../../data/assessmentReference';
import { UNDER_AGE_LABEL } from '../../validations/screenRequirements';
import './DobField.css';

interface Parts { d: string; m: string; y: string }

const MAX_AGE = 110;

/** A Date (browser) or 'YYYY-MM-DD' (saved state from the API) as day / month / year text. */
function toParts(v: DateLike): Parts {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return { d: String(v.getDate()).padStart(2, '0'), m: String(v.getMonth() + 1).padStart(2, '0'), y: String(v.getFullYear()) };
  const iso = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(v) : null;
  return iso ? { d: iso[3], m: iso[2], y: iso[1] } : { d: '', m: '', y: '' };
}

const keyOf = (p: Parts) => `${p.y}-${p.m.padStart(2, '0')}-${p.d.padStart(2, '0')}`;

/** The date (kept even when they're under 18, so Anika can help), and the reason it can't be used yet. */
function check(p: Parts, today = new Date()): { date: Date | null; error: string | null } {
  if (!p.d && !p.m && !p.y) return { date: null, error: null };
  const d = Number(p.d), m = Number(p.m), y = Number(p.y);
  if (!p.d || !p.m || p.y.length !== 4) return { date: null, error: 'Enter your date of birth as DD/MM/YYYY, for example 03/05/1990.' };
  const date = new Date(y, m - 1, d);
  if (m < 1 || m > 12 || d < 1 || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return { date: null, error: "That date doesn't exist. Check the day and month." };
  }
  const age = today.getFullYear() - y - (today.getMonth() < m - 1 || (today.getMonth() === m - 1 && today.getDate() < d) ? 1 : 0);
  if (age < 0 || age > MAX_AGE) return { date: null, error: 'Check the year you were born.' };
  // Under 18: keep the real date (Your profile blocks Continue and Anika shows what they can do instead).
  if (age < MIN_APPLICANT_AGE) return { date, error: `${UNDER_AGE_LABEL}.` };
  return { date, error: null };
}

export interface DobFieldProps {
  value: DateLike;
  /** A local midnight Date (sent as 'YYYY-MM-DD'), or null while the date is incomplete or not valid. Under 18 still gives the date. */
  onChange: (date: Date | null) => void;
}

/**
 * Date of birth as three numeric fields (DD / MM / YYYY), PF-8: no picker to scroll through on a phone.
 * Moves to the next field once one is complete. The journey keeps only a real date; under 18 is kept but
 * flagged here and blocked on Continue (validations/screenRequirements.ts).
 * The Day / Month / Year names are for screen readers; the placeholders show the format, so the three boxes
 * sit on the same line as the other fields in the row (Gender).
 */
export function DobField({ value, onChange }: DobFieldProps) {
  const [parts, setParts] = useState<Parts>(() => toParts(value));
  const [touched, setTouched] = useState(false);
  const day = useRef<HTMLInputElement>(null);
  const month = useRef<HTMLInputElement>(null);
  const year = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLFieldSetElement>(null);

  // A date set from outside (a resumed application) replaces what's typed; our own updates don't.
  const external = toParts(value);
  const [synced, setSynced] = useState(keyOf(external));
  if (keyOf(external) !== synced) {
    setSynced(keyOf(external));
    if (external.y && keyOf(external) !== keyOf(parts)) setParts(external);
  }

  const update = (next: Parts) => {
    setParts(next);
    const { date } = check(next);
    const was = value instanceof Date || typeof value === 'string' ? keyOf(toParts(value)) : '';
    if (date ? keyOf(toParts(date)) !== was : was !== '') onChange(date);
  };

  const refs = { d: day, m: month, y: year };
  const order: (keyof Parts)[] = ['d', 'm', 'y'];

  // Event handlers only: move to the next field once one is complete, back on Backspace in an empty field.
  const onField = (key: keyof Parts, max: number, e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, max);
    update({ ...parts, [key]: v });
    const nextKey = order[order.indexOf(key) + 1];
    if (v.length === max && nextKey) refs[nextKey].current?.focus();
  };
  const onBack = (key: keyof Parts, e: KeyboardEvent<HTMLInputElement>) => {
    const prevKey = order[order.indexOf(key) - 1];
    if (e.key === 'Backspace' && !e.currentTarget.value && prevKey) refs[prevKey].current?.focus();
  };

  const onBlur = (e: FocusEvent<HTMLFieldSetElement>) => {
    if (!group.current?.contains(e.relatedTarget as Node | null)) setTouched(true);
  };

  const { error } = check(parts);
  const showError = error && (touched || parts.y.length === 4);

  return (
    <fieldset className="fld dob-field" data-req="dob" ref={group} onBlur={onBlur} aria-describedby={showError ? 'dob-error' : 'dob-hint'} data-skip-validation="true">
      <legend className="fl">Date of birth <span className="req-star" aria-hidden="true">*</span></legend>
      <div className="dob-inputs">
        <label className="dob-part">
          <span className="sr-only">Day</span>
          <input ref={day} id="dob-day" className="inp" inputMode="numeric" autoComplete="bday-day" placeholder="DD" maxLength={2}
            value={parts.d} onChange={e => onField('d', 2, e)} aria-invalid={showError ? true : undefined} />
        </label>
        <label className="dob-part">
          <span className="sr-only">Month</span>
          <input ref={month} id="dob-month" className="inp" inputMode="numeric" autoComplete="bday-month" placeholder="MM" maxLength={2}
            value={parts.m} onChange={e => onField('m', 2, e)} onKeyDown={e => onBack('m', e)} aria-invalid={showError ? true : undefined} />
        </label>
        <label className="dob-part dob-part--year">
          <span className="sr-only">Year</span>
          <input ref={year} id="dob-year" className="inp" inputMode="numeric" autoComplete="bday-year" placeholder="YYYY" maxLength={4}
            value={parts.y} onChange={e => onField('y', 4, e)} onKeyDown={e => onBack('y', e)} aria-invalid={showError ? true : undefined} />
        </label>
      </div>
      {showError
        ? <div id="dob-error" className="field-validation-error" role="alert"><AlertCircle size={12} aria-hidden="true" />{error}</div>
        : <span id="dob-hint" className="fl-hint">DD/MM/YYYY, as on your photo ID.</span>}
    </fieldset>
  );
}
