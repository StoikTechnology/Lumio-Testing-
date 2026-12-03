import { isUnderAge, landlineError } from '../validations/screenRequirements';
import { suggestAddresses, resolveAddress, ADDRESS_PROVIDER } from '../services/addressLookup';
import { useState, useEffect, useRef, useEffectEvent } from 'react';
import type { KeyboardEvent, Dispatch, SetStateAction } from 'react';
import { AlertCircle, AlertTriangle, Check, CheckCircle2, MapPin, ChevronDown, ListChecks } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from '../components/common/Icon';
import { IconBadge } from '../components/common/IconBadge';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { Card, CardTitle } from '../components/common/Card';
import { AnikaInsightCard } from '../components/common/AnikaInsightCard';
import { ChoiceCard, ChoiceGrid } from '../components/forms/ChoiceCard';
import { Chip, Chips } from '../components/forms/Chip';
import { DateSelect } from '../components/forms/DateSelect';
import { DobField } from './profile/DobField';
import { fullName, getInitials } from '../utils/format';
import { JointApplicant } from '../components/feature/JointApplicant';
import { PartnerIncome } from '../components/feature/PartnerIncome';
import { isAssetProduct } from '../data/products';
import { getStep } from '../constants/screens';
import { CheckItem, FormField } from '../components/forms/FormField';
import { UnderAgeHelp } from '../components/feature/UnderAgeHelp';
import { PhoneInput } from '../components/forms/PhoneInput';
import type { Address, DateLike, Employment, NumLike } from '../types/journey';
import './ProfileScreen.css';

const REL_OPTIONS = [
  { id: 'single',    icon: 'User',         title: 'Single' },
  { id: 'married',   icon: 'Heart',        title: 'Married' },
  { id: 'defacto',   icon: 'Users',        title: 'De facto' },
  { id: 'separated', icon: 'UserMinus',    title: 'Separated' },
  { id: 'divorced',  icon: 'FileX',        title: 'Divorced' },
  { id: 'widowed',   icon: 'Feather',      title: 'Widowed' },
];
const RESIDENCY_OPTIONS = [
  { id: 'citizen', icon: 'Globe',         title: 'Australian citizen' },
  { id: 'pr',      icon: 'ClipboardList', title: 'Permanent resident' },
  { id: 'visa',    icon: 'Plane',         title: 'Visa holder' },
];
// ids are stored and read by the API (living status) — only the labels are copy.
const LIVING_OPTIONS = [
  { id: 'mortgage',       label: 'Own with a mortgage' },
  { id: 'owner',          label: 'Own outright' },
  { id: 'rent---agent',   label: 'Renting through an agent' },
  { id: 'rent---private', label: 'Renting privately' },
  { id: 'family',         label: 'Living with family' },
  { id: 'boarding',       label: 'Boarding' },
];
// Values kept in state.gender ('' = prefer not to say); not used by the engines.
const GENDER_OPTIONS = [
  { id: '',          label: 'Prefer not to say' },
  { id: 'female',    label: 'Female' },
  { id: 'male',      label: 'Male' },
  { id: 'nonbinary', label: 'Non binary' },
  { id: 'other',     label: 'Other' },
];
const EMP_OPTIONS = [
  { id: 'full-time',     label: 'Full time' },
  { id: 'part-time',     label: 'Part time' },
  { id: 'casual',        label: 'Casual' },
  { id: 'contract',      label: 'Contract' },
  { id: 'self-employed', label: 'Self employed' },
  { id: 'not-employed',  label: 'Not employed' },
  { id: 'other',         label: 'Other' },
];
// ids are the values saved in state.dependantAges — only the labels are copy.
const DEPENDANT_AGES = [
  { id: '0–2 years',             label: '0 to 2 years' },
  { id: '3–5 years',             label: '3 to 5 years' },
  { id: '6–12 years',            label: '6 to 12 years' },
  { id: '13–17 years',           label: '13 to 17 years' },
  { id: '18+ (still dependent)', label: '18 or older and still dependent' },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "2 years and 3 months", "1 year", "5 months" */
const durationLabel = (months: number) =>
  [
    Math.floor(months / 12) > 0 ? plural(Math.floor(months / 12), 'year') : '',
    months % 12 > 0 ? plural(months % 12, 'month') : '',
  ].filter(Boolean).join(' and ');

const EMP_META: Record<string, { label: string; icon: string } | undefined> = {
  'full-time':     { label: 'Full time employment',  icon: 'Briefcase'  },
  'part-time':     { label: 'Part time employment',  icon: 'Clock'      },
  'casual':        { label: 'Casual employment',     icon: 'CalendarDays' },
  'contract':      { label: 'Contract employment',   icon: 'FileText'   },
  'self-employed': { label: 'Self employed',         icon: 'Building2'  },
  'other':         { label: 'Other employment',      icon: 'HelpCircle' },
};

const EMP_REQUIRED_MONTHS = 36;
const EMPTY_EMP_ENTRY: Employment = { employer: '', role: '', phone: '', years: '', months: '' };
const AU_STATES = [
  'NSW',
  'QLD',
  'VIC',
  'SA',
  'WA',
  'TAS',
  'ACT',
  'NT',
];

interface ManualAddress {
  streetAddress: string;
  suburb: string;
  state: string;
  postcode: string;
}

/** Anything with a years / months duration (an address or an employment entry). */
interface Duration {
  years?: NumLike;
  months?: NumLike;
}

const buildManualAddress = ({
  streetAddress,
  suburb,
  state,
  postcode,
}: ManualAddress) =>
  [
    streetAddress,
    suburb,
    state,
    postcode,
    'Australia',
  ]
    .filter(Boolean)
    .join(', ');
const toEmpMonths = (e: Duration) =>
  (Math.max(0, Number(e.years) || 0)) * 12 +
  Math.min(11, Math.max(0, Number(e.months) || 0));

// Clamps a raw month input value to [0, 11]; returns '' for empty input.
const clampMonths = (val: unknown) => {
  if (val === '' || val === undefined) return '';
  const n = parseInt(String(val), 10);
  return isNaN(n) ? '' : String(Math.min(11, Math.max(0, n)));
};

// Prevents e/E/./+/- key entry in month number inputs.
const blockInvalidMonthKeys = (e: KeyboardEvent<HTMLInputElement>) => {
  if (['-', '+', '.', 'e', 'E'].includes(e.key)) e.preventDefault();
};

type AddressSuggestion = Awaited<ReturnType<typeof suggestAddresses>>[number];
type ResolvedAddress = Awaited<ReturnType<typeof resolveAddress>>;

interface AddressLookupFieldProps {
  value: string;
  onChange: (value: string, parts?: ResolvedAddress) => void;
  placeholder?: string;
}

function AddressLookupField({
  value,
  onChange,
  placeholder = 'Start typing your address',
}: AddressLookupFieldProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pickedRef = useRef(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [query, setQuery] = useState(value || '');
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  // A failed lookup is never silent (PF-8): say so and open the manual form.
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [manual, setManual] = useState<ManualAddress>({
    streetAddress: '',
    suburb: '',
    state: '',
    postcode: '',
  });

  // Keep the typed text in sync when the saved address changes from outside.
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setQuery(value || '');
  }

  const commitTypedAddress = () => {
    const typed = query.trim();

    if (!typed) {
      setSuggestions([]);
      setDropdownOpen(false);
      setLoadingPlaces(false);
      return;
    }

    onChange(typed);
    setQuery(typed);
    setSuggestions([]);
    setDropdownOpen(false);
    setLoadingPlaces(false);
  };

  const onClickOutside = useEffectEvent((e: MouseEvent) => {
    if (!wrapperRef.current?.contains(e.target as Node | null)) commitTypedAddress();
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => onClickOutside(e);
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const keyword = query.trim();

    if (pickedRef.current) { pickedRef.current = false; return; }
    // Under 3 characters: nothing to search; the render hides stale results.
    if (keyword.length < 3) return;

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setLoadingPlaces(true);
        const list = await suggestAddresses(keyword, controller.signal);
        setSuggestions(list);
        setDropdownOpen(true);
        setLookupError(null);
      } catch (err) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          setSuggestions([]);
          setLookupError("We couldn't search for addresses just now. Enter your address below instead.");
          setManualOpen(true);
        }
      } finally {
        setLoadingPlaces(false);
      }
    }, 450);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  const selectAddress = async (item: AddressSuggestion) => {
    setSuggestions([]);
    setDropdownOpen(false);
    pickedRef.current = true;
    setQuery(item.full);
    try {
      const a = await resolveAddress(item);
      onChange(a.formatted ?? '', a);
      pickedRef.current = true;
      setQuery(a.formatted ?? '');
    } catch {
      onChange(item.full);
      setLookupError("We couldn't get the full details of that address. Check it, or enter it below.");
    }
    setLoadingPlaces(false);
  };

  const applyManualAddress = () => {
    const address = buildManualAddress(manual);

    pickedRef.current = true; // the customer's own address: don't search for it again
    setLookupError(null);
    onChange(address);
    setQuery(address);
    setManualOpen(false);
    setSuggestions([]);
    setDropdownOpen(false);
  };

  return (
    <div className="address-lookup">
      <div className="places-field" ref={wrapperRef}>
        <input
          className="inp"
          placeholder={`⌕  ${placeholder}`}
          value={query}
          onFocus={() => {
            if (suggestions.length > 0) setDropdownOpen(true);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTypedAddress();
            }

            if (e.key === 'Escape') {
              setSuggestions([]);
              setDropdownOpen(false);
            }
          }}
          onChange={e => {
            setQuery(e.target.value);
            onChange(e.target.value);
            setDropdownOpen(true);
          }}
        />

        {dropdownOpen && query.trim().length >= 3 && !loadingPlaces && !lookupError && suggestions.length === 0 && (
          <div className="places-dropdown">
            <div className="places-item muted">We couldn't find that address. Check it, or enter it yourself below.</div>
          </div>
        )}
        {dropdownOpen && query.trim().length >= 3 && (suggestions.length > 0 || loadingPlaces) && (
          <div className="places-dropdown">
            {loadingPlaces && (
              <div className="places-item muted">
                Searching addresses…
              </div>
            )}

            {suggestions.map(item => (
              <button
                type="button"
                key={item.id}
                className="places-item"
                onClick={() => selectAddress(item)}
              >
                <Icon name="MapPin" size={15} />
                <span>{item.text}{item.secondary && <small className="places-sec">{item.secondary}</small>}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {lookupError && <div className="field-validation-error address-error" role="alert"><AlertCircle size={12} aria-hidden="true" />{lookupError}</div>}

      <div className="address-helper">
        <div>
          <strong>Australian address only</strong>
          <span>Start typing and choose your address from the list · {ADDRESS_PROVIDER}</span>
        </div>
      </div>

      <button
        type="button"
        className="manual-address-toggle"
        aria-expanded={manualOpen}
        onClick={() => setManualOpen(v => !v)}
      >
        <span>
          Can't find your address? <strong>Enter it yourself</strong>
        </span>
        <ChevronDown
          size={16}
          style={{
            transform: manualOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.18s ease',
          }}
        />
      </button>

      {manualOpen && (
        <div className="manual-address-box">
          <div className="manual-address-header">
            <div className="manual-address-title">
              <Icon name="Edit3" size={18} />
              <span>Enter your address</span>
            </div>

            <div className="manual-address-subtitle">
              Enter your Australian home address.
            </div>
          </div>

          <div className="fld">
            <label className="fl">Street address</label>
            <input
              className="inp"
              placeholder="For example, 123 George Street"
              value={manual.streetAddress}
              onChange={e =>
                setManual(prev => ({
                  ...prev,
                  streetAddress: e.target.value,
                }))
              }
            />
          </div>

          <div className="manual-address-grid">
            <div className="fld">
              <label className="fl">Suburb</label>
              <input
                className="inp"
                placeholder="For example, Brisbane"
                value={manual.suburb}
                onChange={e =>
                  setManual(prev => ({ ...prev, suburb: e.target.value }))
                }
              />
            </div>

            <div className="fld">
              <label className="fl">State or territory</label>
              <select
                className="sel"
                value={manual.state}
                onChange={e =>
                  setManual(prev => ({ ...prev, state: e.target.value }))
                }
              >
                <option value="">Choose a state</option>
                {AU_STATES.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="fld">
              <label className="fl">Postcode</label>
              <input
                className="inp"
                placeholder="For example, 4000"
                maxLength={4}
                value={manual.postcode}
                onChange={e =>
                  setManual(prev => ({
                    ...prev,
                    postcode: e.target.value.replace(/\D/g, ''),
                  }))
                }
              />
            </div>
          </div>

          <div className="manual-address-actions">
            <button
              type="button"
              className="manual-cancel"
              onClick={() => setManualOpen(false)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="manual-use"
              onClick={applyManualAddress}
            >
              Use this address
            </button>
          </div>
          </div>
      )}
    </div>
  );
}

/* ─── Employer landline (not a mobile) ─────────────────────────── */
function formatLandline(d: string) {
  if (/^1[38]00/.test(d)) return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 10)].filter(Boolean).join(' ');
  if (/^13/.test(d)) return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 6)].filter(Boolean).join(' ');
  if (d.length <= 2) return d;
  return `(${d.slice(0, 2)}) ${[d.slice(2, 6), d.slice(6, 10)].filter(Boolean).join(' ')}`;
}
interface LandlineFieldProps {
  id: string;
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  required?: boolean;
}

function LandlineField({ id, label, value, onChange, required }: LandlineFieldProps) {
  const [touched, setTouched] = useState(false);
  const d = String(value || '').replace(/\D/g, '');
  const err = touched && (required || d) ? landlineError(d) : null;
  return (
    <div className="fld">
      <label className="fl" htmlFor={id}>{label}{required && <span className="req-star">*</span>}</label>
      <input id={id} className={`inp${err ? ' error' : ''}`} type="tel" inputMode="numeric" autoComplete="off" data-skip-validation="true"
        placeholder="(07) 3123 4567" value={formatLandline(d)} aria-invalid={Boolean(err)}
        onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))} onBlur={() => setTouched(true)} />
      {err
        ? <span className="profile-field-error" role="alert"><AlertCircle size={11} />{err}</span>
        : <span className="profile-field-hint">A business landline with area code, or a 1300, 1800 or 13 number. Not a mobile.</span>}
    </div>
  );
}

/* ─── Employment history block (per type) ─────────────────────── */
type EmpField = 'employer' | 'role' | 'phone' | 'years' | 'months';

interface EmploymentBlockProps {
  typeId: string;
  label: string;
  icon: string;
  entries: Employment[];
  onUpdate: (idx: number, field: EmpField, value: string) => void;
  otherText: string;
  setOtherText: Dispatch<SetStateAction<string>>;
}

function EmploymentBlock({ typeId, label, icon, entries, onUpdate, otherText, setOtherText }: EmploymentBlockProps) {
  const totalMonths = entries.reduce((s, e) => s + toEmpMonths(e), 0);
  const satisfied   = totalMonths >= EMP_REQUIRED_MONTHS;

  return (
    <motion.div
      className="emp-block"
      layout
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
    >
      <div className="emp-block-header">
        <IconBadge name={icon} iconSize={15} />
        <span className="emp-block-title">{label}</span>
      </div>

      {/* Current employment entry */}
      <div className="rh-section-label" style={{ marginBottom: 12 }}>
        <span className="rh-live-dot" />
        Current employment
      </div>

      <div className="g2">
        <div className="fld" data-req={`employer-${typeId}`}>
          <label className="fl">{typeId === 'self-employed' ? 'Business name or ABN' : 'Employer name'} <span className="req-star">*</span></label>
          <input className="inp" placeholder={typeId === 'self-employed' ? 'For example, Smith Electrical' : 'For example, Acme Logistics Pty Ltd'}
            value={entries[0].employer}
            onChange={e => onUpdate(0, 'employer', e.target.value)} />
        </div>
        <LandlineField
          id={`employer-phone-${typeId}`}
          label={typeId === 'self-employed' ? 'Business phone (optional)' : 'Employer phone (landline)'}
          required={typeId !== 'self-employed'}
          value={entries[0].phone}
          onChange={(value: string) => onUpdate(0, 'phone', value)}
        />
      </div>

      <div className="fld">
        <label className="fl">Job title</label>
        <input className="inp" placeholder="For example, Senior Analyst"
          value={entries[0].role}
          onChange={e => onUpdate(0, 'role', e.target.value)} />
      </div>

      <div className="g2">
        <div className="fld" style={{ marginBottom: typeId === 'other' ? undefined : 0 }}>
          <label className="fl">Years in role</label>
          <input className="inp" type="number" min="0" placeholder="Years"
            value={entries[0].years}
            onChange={e => onUpdate(0, 'years', e.target.value)} />
        </div>
        <div className="fld" style={{ marginBottom: typeId === 'other' ? undefined : 0 }}>
          <label className="fl">Months (0 to 11)</label>
          <input className="inp" type="number" inputMode="numeric" pattern="[0-9]*"
            min="0" max="11" step="1" placeholder="Months"
            value={entries[0].months}
            onChange={e => onUpdate(0, 'months', e.target.value)}
            onKeyDown={blockInvalidMonthKeys} />
        </div>
      </div>

      {typeId === 'other' && (
        <div className="fld" style={{ marginBottom: 0 }}>
          <label className="fl">Describe your employment</label>
          <input className="inp"
            placeholder="For example, freelance photographer"
            value={otherText}
            onChange={e => setOtherText(e.target.value)} />
        </div>
      )}

      {/* Previous employment entries — animated, progressive */}
      <AnimatePresence initial={false}>
        {entries.slice(1).map((entry, relIdx) => {
          const idx       = relIdx + 1;
          const runningMo = entries.slice(0, idx).reduce((s, e) => s + toEmpMonths(e), 0);
          const stillNeed = Math.max(0, EMP_REQUIRED_MONTHS - runningMo);
          const pct       = Math.min(100, Math.round((runningMo / EMP_REQUIRED_MONTHS) * 100));
          const needLabel = stillNeed === 0
            ? 'Employment history complete'
            : `${durationLabel(stillNeed)} more needed`;

          return (
            <motion.div
              key={idx}
              className="rh-prev-block"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <div className="rh-prev-header">
                <div className="rh-prev-icon">
                  <AlertTriangle size={12} />
                </div>
                <div className="rh-prev-header-body">
                  <div className="rh-prev-title">Previous employment {relIdx + 1}</div>
                  <div className="rh-prev-sub">{needLabel}</div>
                </div>
                <div className="rh-prev-pct">{pct}%</div>
              </div>

              <div className="rh-prev-body">
                <div className="g2">
                  <div className="fld">
                    <label className="fl">Employer name or ABN</label>
                    <input className="inp" placeholder="For example, Acme Logistics Pty Ltd"
                      value={entry.employer}
                      onChange={e => onUpdate(idx, 'employer', e.target.value)} />
                  </div>
                  <div className="fld">
                    <label className="fl">Job title</label>
                    <input className="inp" placeholder="For example, Sales Manager"
                      value={entry.role}
                      onChange={e => onUpdate(idx, 'role', e.target.value)} />
                  </div>
                  <div className="fld" style={{ marginBottom: 0 }}>
                    <label className="fl">Years there</label>
                    <input className="inp" type="number" min="0" placeholder="Years"
                      value={entry.years}
                      onChange={e => onUpdate(idx, 'years', e.target.value)} />
                  </div>
                  <div className="fld" style={{ marginBottom: 0 }}>
                    <label className="fl">Months (0 to 11)</label>
                    <input className="inp" type="number" inputMode="numeric" pattern="[0-9]*"
                      min="0" max="11" step="1" placeholder="Months"
                      value={entry.months}
                      onChange={e => onUpdate(idx, 'months', e.target.value)}
                      onKeyDown={blockInvalidMonthKeys} />
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>

      {/* Employment history summary strip */}
      {totalMonths > 0 && (
        <div className={`rh-summary ${satisfied ? 'ok' : 'warn'}`}>
          {satisfied ? (
            <>
              <CheckCircle2 size={14} />
              <span>
                Employment history complete: {durationLabel(totalMonths)} recorded
              </span>
            </>
          ) : (
            <>
              <AlertTriangle size={14} />
              <span>Lenders need 3 years of employment history. Add {durationLabel(EMP_REQUIRED_MONTHS - totalMonths)} more.</span>
            </>
          )}
        </div>
      )}
    </motion.div>
  );
}

/* ─── Main screen ─────────────────────────────────────────────── */
export function ProfileScreen() {
  const { state, updateState, toggleDependantAge, toggleEmploymentType, next, prev, flow } = useApp();

  const isCouple = ['married', 'defacto'].includes(state.relationshipStatus);

  // Clear joint applicant when couple status is lost
  useEffect(() => {
    if (!isCouple) updateState({ jointApplicant: false });
  }, [isCouple, updateState]);

  // dob / visaExpiry / empHistory / addresses live in context so the
  // assessment engine can read them after the customer leaves this screen.
  const { setField } = useApp();
  const dob          = state.dob;
  const setDob       = (v: DateLike) => setField('dob', v);
  const visaExpiry   = state.visaExpiry;
  const setVisaExpiry = (v: DateLike) => setField('visaExpiry', v);
  const [otherEmpText, setOtherEmpText] = useState('');
  const empHistory   = state.empHistory;
  const setEmpHistory = (fn: (prev: Record<string, Employment[]>) => Record<string, Employment[]>) => setField('empHistory', fn);

  // ── Dynamic residential history ──────────────────────────────
  const EMPTY_ADDR: Address = { address: '', years: '', months: '', status: '' };
  const REQUIRED_MONTHS = 36;

  const addresses    = state.addresses?.length ? state.addresses : [{ ...EMPTY_ADDR }];
  const setAddresses = (fn: (prev: Address[]) => Address[]) => setField('addresses', fn);

  const toAddrMonths = (a: Duration) =>
    (Math.max(0, Number(a.years) || 0)) * 12 +
    Math.min(11, Math.max(0, Number(a.months) || 0));

  // Number of address slots to show: stop when cumulative >= 36,
  // or add one more empty slot if current last entry has a duration.
  const visibleCount = (() => {
    let running = 0;
    for (let i = 0; i < addresses.length; i++) {
      const mo = toAddrMonths(addresses[i]);
      running += mo;
      if (running >= REQUIRED_MONTHS) return i + 1;
      if (mo === 0) return i + 1; // don't cascade past an empty entry
    }
    return addresses.length + 1; // need one more
  })();

  // Padded view — always exactly visibleCount entries for rendering
  const viewAddrs = Array.from({ length: visibleCount }, (_, i) =>
    addresses[i] ?? { ...EMPTY_ADDR }
  );

  const totalAddrMonths = viewAddrs.reduce((s, a) => s + toAddrMonths(a), 0);
  const addrSatisfied   = totalAddrMonths >= REQUIRED_MONTHS;

  const updateAddr = <K extends keyof Address>(idx: number, field: K, value: Address[K]) => {
    const val = field === 'months' ? clampMonths(value) : value;
    if (idx === 0 && field === 'status' && typeof value === 'string') updateState({ livingStatus: value });
    setAddresses(prev => {
      const padded = [...prev];
      while (padded.length <= idx) padded.push({ ...EMPTY_ADDR });
      return padded.map((a, i) => i === idx ? { ...a, [field]: val } : a);
    });
  };

  // Initials stay first + last; the full name shows the middle name too (as on their ID).
  const initials = getInitials(state.firstName, state.lastName);
  const displayName = fullName(state.firstName, state.noMiddleName ? '' : state.middleName, state.lastName);
  const underAge = isUnderAge(state.dob);

  // ── Dynamic employment history ────────────────────────────────
  const getEmpEntries = (typeId: string): Employment[] => empHistory[typeId] ?? [{ ...EMPTY_EMP_ENTRY }];

  const getEmpVisibleCount = (typeId: string) => {
    const entries = getEmpEntries(typeId);
    let running = 0;
    for (let i = 0; i < entries.length; i++) {
      const mo = toEmpMonths(entries[i]);
      running += mo;
      if (running >= EMP_REQUIRED_MONTHS) return i + 1;
      if (mo === 0) return i + 1;
    }
    return entries.length + 1;
  };

  const getEmpViewEntries = (typeId: string) => {
    const count = getEmpVisibleCount(typeId);
    return Array.from({ length: count }, (_, i) =>
      getEmpEntries(typeId)[i] ?? { ...EMPTY_EMP_ENTRY }
    );
  };

  const updateEmpHistory = (typeId: string, idx: number, field: EmpField, value: string) => {
    const val = field === 'months' ? clampMonths(value) : value;
    setEmpHistory(prev => {
      const current = prev[typeId] ?? [{ ...EMPTY_EMP_ENTRY }];
      const padded  = [...current];
      while (padded.length <= idx) padded.push({ ...EMPTY_EMP_ENTRY });
      return {
        ...prev,
        [typeId]: padded.map((e, i) => i === idx ? { ...e, [field]: val } : e),
      };
    });
  };

  // "not-employed" is exclusive and needs no employer form
  const activeEmpTypes = state.employmentTypes.filter(t => t !== 'not-employed');
  // Several jobs (for example full time and casual), self employment or other work: each gets its own details.
  const jobCount = activeEmpTypes.length;

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('profile')} · Your profile`}
        title="Your"
        titleGradient="profile"
        sub={
          <>
            <span style={{ display: 'block' }}>
              Tell us about yourself and your household so Anika, our AI assistant, can find lenders and loans that suit you.
            </span>
            <span className="sh-sub-row" style={{ marginTop: 9 }}>
              <AlertTriangle size={13} style={{ color: 'rgba(251, 191, 36, 0.85)' }} />
              <span>
                Make sure your details are correct and match your{' '}
                <strong style={{ fontWeight: 600, color: 'var(--accent)' }}>photo ID</strong>.
              </span>
            </span>
          </>
        }
      />

      {/* ── Personal information ─────────────────────────────── */}
      <Card>
        <CardTitle icon="User">Personal information</CardTitle>
        <div className="flex-between" style={{ gap: 20, marginBottom: 22, paddingBottom: 20, borderBottom: '1px solid var(--border)' }}>
          <div className="profile-avatar" aria-hidden="true">{initials.includes('?') ? <Icon name="User" size={28} /> : initials}</div>
          <div>
            <div className="text-strong">
              {displayName || 'Your name'}
            </div>
            <div className="text-small text-border2" style={{ marginTop: 3 }}>
              Applicant · Lumio Finance
            </div>
          </div>
        </div>
        {/* First, middle and last name, as on their photo ID and credit file. */}
        <div className="profile-names">
          <FormField label="First name" required htmlFor="profile-first">
            <input id="profile-first" className="inp" placeholder="First name" autoComplete="given-name" value={state.firstName} onChange={e => updateState({ firstName: e.target.value })} />
          </FormField>
          <div className="fld profile-middle" data-req="middle-name">
            <label className="fl" htmlFor="profile-middle">Middle name<span className="req-star" aria-hidden="true">*</span></label>
            <input
              id="profile-middle"
              className="inp"
              placeholder={state.noMiddleName ? 'No middle name' : 'Middle name'}
              autoComplete="additional-name"
              value={state.noMiddleName ? '' : state.middleName ?? ''}
              disabled={state.noMiddleName === true}
              onChange={e => updateState({ middleName: e.target.value })}
            />
            <CheckItem
              checked={state.noMiddleName === true}
              onToggle={() => updateState(state.noMiddleName ? { noMiddleName: false } : { noMiddleName: true, middleName: '' })}
            >
              I don't have a middle name
            </CheckItem>
          </div>
          <FormField label="Last name" required htmlFor="profile-last">
            <input id="profile-last" className="inp" placeholder="Last name" autoComplete="family-name" value={state.lastName} onChange={e => updateState({ lastName: e.target.value })} />
          </FormField>
        </div>
        {/* Date of birth and gender: one pair on one line (stacked on a phone), same label, height and hint. */}
        <div className="profile-pair">
          <DobField value={dob} onChange={setDob} />
          <FormField label="Gender (optional)" htmlFor="profile-gender" hint="It doesn't affect your matches." className="profile-gender">
            <select id="profile-gender" className="sel" autoComplete="sex" value={state.gender ?? ''} onChange={e => updateState({ gender: e.target.value })}>
              {GENDER_OPTIONS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </FormField>
        </div>
        {underAge && <UnderAgeHelp dob={state.dob} from="profile" />}
        <div className="g2">
          <FormField label="Mobile" required htmlFor="profile-mobile">
            <PhoneInput id="profile-mobile" value={state.mobile} onChange={value => updateState({ mobile: value })} />
          </FormField>
          <div className="fld">
            <label className="fl">Email <span className="req-star">*</span></label>
            <input
              className="inp"
              type="email"
              placeholder="name@example.com"
              value={state.email ?? ''}
              onChange={e => updateState({ email: e.target.value })}
            />
          </div>
        </div>
      </Card>

      {/* ── Residency ─────────────────────────────────────────── */}
      <Card>
        <CardTitle icon="Globe">Residency status <span className="req-star" aria-hidden="true">*</span></CardTitle>
        <ChoiceGrid cols={3} label="Residency status" data-req="residency">
          {RESIDENCY_OPTIONS.map(r => (
            <ChoiceCard key={r.id} selected={state.residency === r.id} onClick={() => updateState({ residency: r.id })}>
              <div className="cc-icon"><Icon name={r.icon} size={22} /></div>
              <div className="cc-title">{r.title}</div>
            </ChoiceCard>
          ))}
        </ChoiceGrid>
        <div className="divider" />
        <AnikaInsightCard
          variant="info"
          message="Your residency status affects which lenders can help. Not all lenders lend to visa holders, and those that do may ask for a copy of your visa showing how long it has left to run."
          summary="We ask about residency so we only match you with lenders that can help."
        />
        {state.residency === 'visa' && (
          <div className="g2">
            <FormField label="Visa class">
              <select className="sel">
                <option value="">Choose one</option>
                <option>482: Skills in Demand (formerly Temporary Skill Shortage)</option>
                <option>485: Temporary Graduate</option>
                <option>500: Student</option>
                <option>820: Partner (temporary)</option>
                <option>Other visa</option>
              </select>
            </FormField>
            <FormField label="Visa subclass number"><input className="inp" inputMode="numeric" placeholder="For example, 482" /></FormField>
            <FormField label="Visa expiry date"><DateSelect value={visaExpiry} onChange={setVisaExpiry} yearRange={[new Date().getFullYear(), new Date().getFullYear() + 15]} /></FormField>
            <FormField label="Work rights">
              <select className="sel"><option>Full work rights</option><option>Limited work rights</option><option>No work rights</option></select>
            </FormField>
          </div>
        )}
      </Card>

      {/* ── Relationship & household ──────────────────────────── */}
      <Card>
        <CardTitle icon="Users">Relationship and household</CardTitle>
        <FormField as="group" label="Relationship status" required>
          <ChoiceGrid cols={6} className="rel-grid" label="Relationship status" data-req="relationship">
            {REL_OPTIONS.map(r => (
              <ChoiceCard key={r.id} selected={state.relationshipStatus === r.id} onClick={() => updateState({ relationshipStatus: r.id })}>
                <div className="cc-icon rel-icon"><Icon name={r.icon} size={20} /></div>
                <div className="cc-title">{r.title}</div>
              </ChoiceCard>
            ))}
          </ChoiceGrid>
        </FormField>
        <div className="divider" />
        <FormField as="group" label="Number of dependants" required className="dep-field">
          <div className="text-small text-border2 dep-hint">Include children and anyone else who relies on you financially.</div>
          <Chips className="dep-grid" label="Number of dependants" data-req="dependants">
            {[0,1,2,3,4,'5+'].map((n, i) => (
              <Chip key={i} className="dep-chip" selected={state.dependants !== '' && state.dependants !== null && state.dependants !== undefined && Number(state.dependants) === i} onClick={() => updateState({ dependants: i, ...(i === 0 ? { dependantAges: [] } : {}) })}>
                {n}
              </Chip>
            ))}
          </Chips>
          {Number(state.dependants) > 0 && (
            <div>
              <div className="text-small text-border2" style={{ margin: '12px 0 8px' }}>Their ages (choose all that apply)</div>
              <Chips>
                {DEPENDANT_AGES.map(a => (
                  <Chip key={a.id} selected={state.dependantAges.includes(a.id)} onClick={() => toggleDependantAge(a.id)}>{a.label}</Chip>
                ))}
              </Chips>
              <AnikaInsightCard
                variant="warning"
                style={{ marginTop: 12, marginBottom: 0 }}
                message="Lenders use your dependants' ages to estimate your household's living costs. Younger dependants usually mean higher estimated costs, which can lower how much you can borrow."
                summary="Younger dependants usually mean higher estimated living costs."
              />
            </div>
          )}
        </FormField>
      </Card>

      {/* ── Joint applicant ───────────────────────────────── */}
      <AnimatePresence>
        {isCouple && flow !== 'director' && state.loanUse !== 'business' && (
          <motion.div
            key="joint-applicant"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            {isAssetProduct(state.loanType) ? <JointApplicant /> : <PartnerIncome />}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Residential history ───────────────────────────────── */}
      <Card>
        <CardTitle icon="Home">Address history</CardTitle>

        {/* Current address block */}
        <div className="rh-section-label">
          <span className="rh-live-dot" />
          Current address
        </div>

        <div className="fld">
          <label className="fl">Home address <span className="req-star">*</span></label>
          <AddressLookupField
            value={viewAddrs[0].address}
            onChange={(value, parts) => { updateAddr(0, 'address', value); if (parts) updateAddr(0, 'parts', parts); }}
          />
        </div>

        <div className="fld">
          <label className="fl">Living situation <span className="req-star" aria-hidden="true">*</span></label>
          <Chips className="chips-grid living-chips" label="Living situation" data-req="living">
            {LIVING_OPTIONS.map(({ id, label }) => (
              <Chip key={id}
                selected={state.livingStatus === id}
                onClick={() => { updateState({ livingStatus: id }); updateAddr(0, 'status', id); }}>
                {label}
              </Chip>
            ))}
          </Chips>
        </div>

        <div className="g2">
          <div className="fld">
            <label className="fl">Years at address</label>
            <input className="inp" type="number" min="0" placeholder="Years"
              value={viewAddrs[0].years}
              onChange={e => updateAddr(0, 'years', e.target.value)} />
          </div>
          <div className="fld">
            <label className="fl">Months (0 to 11)</label>
            <input className="inp" type="number" inputMode="numeric" pattern="[0-9]*"
              min="0" max="11" step="1" placeholder="Months"
              value={viewAddrs[0].months}
              onChange={e => updateAddr(0, 'months', e.target.value)}
              onKeyDown={blockInvalidMonthKeys} />
          </div>
        </div>

        {/* Previous address blocks — animated, progressive */}
        <AnimatePresence initial={false}>
          {viewAddrs.slice(1).map((addr, relIdx) => {
            const idx        = relIdx + 1;
            const runningMo  = viewAddrs.slice(0, idx).reduce((s, a) => s + toAddrMonths(a), 0);
            const stillNeed  = Math.max(0, REQUIRED_MONTHS - runningMo);
            const pct        = Math.min(100, Math.round((runningMo / REQUIRED_MONTHS) * 100));
            const needLabel  = stillNeed === 0
              ? 'Address history complete'
              : `${durationLabel(stillNeed)} more needed`;

            return (
              <motion.div
                key={idx}
                className="rh-prev-block"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              >
                <div className="rh-prev-header">
                  <div className="rh-prev-icon">
                    <MapPin size={12} />
                  </div>
                  <div className="rh-prev-header-body">
                    <div className="rh-prev-title">Previous address {relIdx + 1}</div>
                    <div className="rh-prev-sub">{needLabel}</div>
                  </div>
                  <div className="rh-prev-pct">{pct}%</div>
                </div>

                <div className="rh-prev-body">
                  <div className="fld">
                    <label className="fl">Address</label>
                    <AddressLookupField
                      value={addr.address}
                      placeholder="Start typing your previous address"
                      onChange={(value, parts) => { updateAddr(idx, 'address', value); if (parts) updateAddr(idx, 'parts', parts); }}
                    />
                  </div>
                  <div className="fld">
                    <label className="fl">Living situation</label>
                    <select className="sel" value={addr.status}
                      onChange={e => updateAddr(idx, 'status', e.target.value)}>
                      <option value="">Choose one</option>
                      {LIVING_OPTIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </div>
                  <div className="g2">
                    <div className="fld" style={{ marginBottom: 0 }}>
                      <label className="fl">Years at address</label>
                      <input className="inp" type="number" min="0" placeholder="Years"
                        value={addr.years}
                        onChange={e => updateAddr(idx, 'years', e.target.value)} />
                    </div>
                    <div className="fld" style={{ marginBottom: 0 }}>
                      <label className="fl">Months (0 to 11)</label>
                      <input className="inp" type="number" inputMode="numeric" pattern="[0-9]*"
                        min="0" max="11" step="1" placeholder="Months"
                        value={addr.months}
                        onChange={e => updateAddr(idx, 'months', e.target.value)}
                        onKeyDown={blockInvalidMonthKeys} />
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Status summary — only show once user has started filling */}
        {totalAddrMonths > 0 && (
          <div className={`rh-summary ${addrSatisfied ? 'ok' : 'warn'}`}>
            {addrSatisfied ? (
              <>
                <CheckCircle2 size={14} />
                <span>
                  Address history complete: {durationLabel(totalAddrMonths)} recorded
                </span>
              </>
            ) : (
              <>
                <AlertTriangle size={14} />
                <span>
                  Lenders need 3 years of address history. Add {durationLabel(REQUIRED_MONTHS - totalAddrMonths)} more.
                </span>
              </>
            )}
          </div>
        )}
      </Card>

      {/* ── Employment ────────────────────────────────────────── */}
      <Card>
        <CardTitle icon="Briefcase" iconWrapperClass="emp-block-icon" iconSize={15}>Employment</CardTitle>

        <FormField as="group" label="Employment type" required data-req="employment" className="emp-type-field">
          <span className="emp-multi-hint"><ListChecks size={13} aria-hidden="true" />Choose all that apply</span>
          <Chips className="chips-grid emp-type-grid" label="Employment type, choose all that apply">
            {EMP_OPTIONS.map(({ id, label }) => {
              const on = state.employmentTypes.includes(id);
              return (
                <Chip key={id} className="emp-chip" selected={on} onClick={() => toggleEmploymentType(id)}>
                  <span className="emp-chip-box" aria-hidden="true">{on && <Check size={11} strokeWidth={3} />}</span>
                  {label}
                </Chip>
              );
            })}
          </Chips>
        </FormField>
        {!state.employmentTypes.includes('not-employed') && (
          <AnikaInsightCard
            variant="info"
            title={jobCount > 1 ? 'Your jobs' : 'More than one job?'}
            style={{ marginTop: 4 }}
            message={jobCount > 1
              ? `You've chosen ${jobCount} types of work. Add the details for each one below, so lenders can count all of your income.`
              : "If you have more than one job, choose each type that applies, for example a full time job and a casual job. I'll ask for each employer's details, so lenders can count all of your income."}
          />
        )}

        <AnimatePresence initial={false}>
          {activeEmpTypes.map(typeId => (
            <EmploymentBlock
              key={typeId}
              typeId={typeId}
              label={EMP_META[typeId]?.label ?? typeId}
              icon={EMP_META[typeId]?.icon ?? 'Briefcase'}
              entries={getEmpViewEntries(typeId)}
              onUpdate={(idx, field, value) => updateEmpHistory(typeId, idx, field, value)}
              otherText={otherEmpText}
              setOtherText={setOtherEmpText}
            />
          ))}
        </AnimatePresence>
      </Card>

      <BtnRow>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={next}>Continue →</BtnPrimary>
      </BtnRow>
    </div>
  );
}
