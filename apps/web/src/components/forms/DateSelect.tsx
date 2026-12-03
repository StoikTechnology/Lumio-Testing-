import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { PHONE_QUERY, useMediaQuery } from '../ui/useMediaQuery';
import type { DateLike } from '../../types/journey';
import { createPortal } from 'react-dom';
import { DayPicker } from 'react-day-picker';
import { CalendarDays, X } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { isTopOverlay, useOverlay } from '../ui/overlay';
import { useFieldId } from './fieldContext';
import { cn } from '../../utils/cn';
import 'react-day-picker/style.css';
import './DateSelect.css';

const FMT = new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
const GAP = 6;

export interface DateSelectProps {
  /** In the browser this is always a Date (or empty); DateLike for call-site compatibility. */
  value?: DateLike;
  onChange?: (date: Date | null) => void;
  /** [fromYear, toYear] for the year dropdown */
  yearRange?: [number, number];
  id?: string;
}

/**
 * Date picker. Desktop: an opaque popover under the field that flips above it when there isn't
 * room below (the floating BtnRow counts as no room). Phone: a bottom sheet. The clear button sits
 * next to the trigger, not inside it (no nested controls). Escape closes and focus returns.
 */
export function DateSelect({ value: rawValue = null, onChange, yearRange, id: idProp }: DateSelectProps) {
  const value = rawValue instanceof Date ? rawValue : null;
  const field = useFieldId();
  const id = idProp ?? field.id;
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placement: 'below' | 'above' }>({ top: 0, left: 0, placement: 'below' });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [yrFrom, yrTo] = yearRange ?? [1940, new Date().getFullYear()];
  const midYear = Math.floor((yrFrom + yrTo) / 2);
  // Stable bounds and a month kept here, not inside DayPicker: when the picker moves between the popover
  // and the phone sheet (a resize), or its parent re-renders, it remounts on the same month instead of
  // jumping back, so the day buttons stay put and can be clicked.
  const startMonth = useMemo(() => new Date(yrFrom, 0), [yrFrom]);
  const endMonth = useMemo(() => new Date(yrTo, 11), [yrTo]);
  const [month, setMonth] = useState<Date>(() => value ?? new Date(midYear, 0));
  const popover = open && !phone;
  const overlayId = useOverlay(popover);

  // Place the popover: below the trigger, or above it when the space below (minus the BtnRow) is too small.
  useLayoutEffect(() => {
    if (!popover) return;
    const place = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const p = popupRef.current?.getBoundingClientRect();
      if (!t || !p) return;
      const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--btnrow-h')) || 0;
      const roomBelow = window.innerHeight - bar - t.bottom - GAP;
      const above = roomBelow < p.height && t.top - GAP > roomBelow;
      const top = above ? Math.max(8, t.top - GAP - p.height) : t.bottom + GAP;
      const left = Math.max(8, Math.min(t.left, window.innerWidth - p.width - 8));
      setPos({ top, left, placement: above ? 'above' : 'below' });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [popover]);

  // Popover: close on outside click, page scroll and Escape.
  useEffect(() => {
    if (!popover) return undefined;
    const outside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!triggerRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    const onScroll = (e: Event) => { if (!popupRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopOverlay(overlayId)) { e.stopPropagation(); setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [popover, overlayId]);

  const notify = () => requestAnimationFrame(() => triggerRef.current?.dispatchEvent(new Event('change', { bubbles: true })));

  const handleSelect = (d: Date | undefined) => {
    onChange?.(d ?? null);
    notify();
    if (d) { setOpen(false); triggerRef.current?.focus(); }
  };

  const handleClear = () => {
    onChange?.(null);
    notify();
    triggerRef.current?.focus();
  };

  const picker = (
    <DayPicker
      mode="single"
      selected={value ?? undefined}
      onSelect={handleSelect}
      captionLayout="dropdown"
      startMonth={startMonth}
      endMonth={endMonth}
      month={month}
      onMonthChange={setMonth}
      autoFocus
    />
  );

  return (
    <div className={cn('dp', value && 'dp--set')}>
      <button
        type="button"
        id={id}
        ref={triggerRef}
        className={cn('dp__trigger', value && 'dp__trigger--set')}
        onClick={() => { if (!open && value) setMonth(value); setOpen(o => !o); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={field.describedBy}
      >
        <CalendarDays size={16} className="dp__cal-icon" aria-hidden="true" />
        <span className="dp__label">{value ? FMT.format(value) : 'Choose a date'}</span>
      </button>
      {value && (
        <button type="button" className="dp__clear" aria-label="Clear date" onClick={handleClear}>
          <X size={14} aria-hidden="true" />
        </button>
      )}

      {popover && createPortal(
        <div
          className={cn('dp__popup', 'dp__popover', `dp__popover--${pos.placement}`)}
          ref={popupRef}
          role="dialog"
          aria-label="Choose a date"
          style={{ top: pos.top, left: pos.left }}
        >
          {picker}
        </div>,
        document.body,
      )}

      <Sheet open={open && phone} onClose={() => setOpen(false)} variant="sheet" title="Choose a date" className="dp__popup dp__sheet">
        {picker}
      </Sheet>
    </div>
  );
}
