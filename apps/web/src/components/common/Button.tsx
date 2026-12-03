import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, MouseEventHandler, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, AlertCircle, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { anikaLiveVisible } from '../anika/visibility';
import { useApp } from '../../context/AppContext';
import { SCREENS } from '../../constants/screens';
import { missingFor } from '../../validations/screenRequirements';
import type { MissingItem } from '../../validations/screenRequirements';
import { clearMissingMarks, jumpTo, markMissing } from '../forms/missingFields';
import { cn } from '../../utils/cn';
import { PHONE_QUERY, useMediaQuery } from '../ui/useMediaQuery';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger-ghost' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** primary: gradient fill, one per view · secondary: accent outline · ghost: glass with border (Back)
   *  · danger-ghost: destructive, outlined in red · link: inline text button */
  variant?: ButtonVariant;
  /** sm 36px · md 46px (default) · lg 52px. All use --r12. */
  size?: ButtonSize;
  /** Leading lucide icon (component, not element), for example icon={Upload}. */
  icon?: LucideIcon;
  /** Trailing lucide icon, for example iconRight={ArrowRight}. */
  iconRight?: LucideIcon;
  /** Shows a spinner, sets aria-busy and blocks clicks (keeps the label so the width doesn't jump). */
  loading?: boolean;
  /** Full width. */
  block?: boolean;
  children?: ReactNode;
}

const ICON_SIZE: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18 };

/**
 * The one button (DS-8). Use it for every action; keep a screen specific className only for layout
 * or tests (never for colour, height or radius).
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon: IconL, iconRight: IconR, loading = false, block = false, className, children, disabled, type = 'button', onClick, ...rest },
  ref,
) {
  const s = ICON_SIZE[size];
  return (
    <button
      ref={ref}
      type={type}
      className={cn('btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block', loading && 'btn-loading', className)}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      {...rest}
    >
      {loading
        ? <Loader2 size={s} className="btn-spin" aria-hidden="true" />
        : IconL && <IconL size={s} className="btn-ico btn-ico-l" strokeWidth={2.2} aria-hidden="true" />}
      {children !== undefined && children !== null && <span className="btn-label">{children}</span>}
      {IconR && !loading && <IconR size={s} className="btn-ico btn-ico-r" strokeWidth={2.2} aria-hidden="true" />}
    </button>
  );
});

/* ── Legacy wrappers (BtnRow navigation): "← Back" / "Continue →" text arrows become icons ── */

function stripArrows(children: ReactNode): { label: ReactNode; left: boolean; right: boolean } {
  if (typeof children !== 'string') return { label: children, left: false, right: false };
  let s = children;
  const left = s.startsWith('← ');
  const right = s.endsWith('→');
  if (left) s = s.slice(2);
  if (right) s = s.slice(0, -1).trimEnd();
  return { label: s, left, right };
}

export interface NavButtonProps {
  children?: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  style?: CSSProperties;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}

/** Continue (primary). Prefer <Button variant="primary" iconRight={ArrowRight}> in new code. */
export function BtnPrimary({ children, onClick, style, disabled, loading, className }: NavButtonProps) {
  const { label, right } = stripArrows(children);
  return <Button variant="primary" iconRight={right ? ArrowRight : undefined} onClick={onClick} style={style} disabled={disabled} loading={loading} className={cn('btn-nav-next', className)}>{label}</Button>;
}

/** Back (ghost). Prefer <Button variant="ghost" icon={ArrowLeft}> in new code. */
export function BtnGhost({ children, onClick, style, disabled, loading, className }: NavButtonProps) {
  const { label, left } = stripArrows(children);
  return <Button variant="ghost" icon={left ? ArrowLeft : undefined} onClick={onClick} style={style} disabled={disabled} loading={loading} className={cn('btn-nav-back', className)}>{label}</Button>;
}

/* ── Floating action bar ─────────────────────────────────────────────────────────────────── */

export interface BtnRowProps {
  children?: ReactNode;
  style?: CSSProperties;
  /** Extra missing items from the screen (useGuardedContinue). Merged with the screen rules. */
  missing?: MissingItem[];
  /** When the screen's own guard blocked Continue (useGuardedContinue). */
  blockedAt?: number | null;
}

/**
 * Floating action bar: ghost Back, gradient Continue, always in reach. After a blocked Continue it
 * marks every missing field inline (scrolls to and focuses the first) and lists what's still needed
 * (live; items disappear as they're completed). On phone the list collapses to
 * "N answers needed · Show" so the bar stays compact. Its height is published as --btnrow-h so the
 * Anika button and FloatingScrollNav sit above it.
 */
export function BtnRow({ children, style, missing: extra, blockedAt }: BtnRowProps) {
  const { state, assessment, flow } = useApp();
  const phone = useMediaQuery(PHONE_QUERY);
  // The phone list is expanded for one block only (a new blocked Continue collapses it again).
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const rail = anikaLiveVisible(state, flow);
  const ruleBlocked = state.blocked?.screen === state.currentScreen;
  const ruleMissing = ruleBlocked ? missingFor(SCREENS[state.currentScreen]?.id, state, assessment) : [];
  const missing = [...ruleMissing, ...(blockedAt ? extra ?? [] : [])];
  const blockKey = `${ruleBlocked ? state.blocked?.at : ''}:${blockedAt ?? ''}`;
  const missingKey = missing.map(m => `${m.label}@${m.target ?? ''}`).join('|');
  const expanded = expandedFor === blockKey;
  const setExpanded = (on: boolean) => setExpandedFor(on ? blockKey : null);

  // Keep the inline marks in step with what's still missing.
  useEffect(() => {
    if (!missingKey) { clearMissingMarks(); return undefined; }
    const frame = requestAnimationFrame(() => markMissing(missing));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- missingKey captures `missing`
  }, [missingKey]);
  useEffect(() => () => clearMissingMarks(), []);

  // Publish the bar's height for the floating buttons above it.
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return undefined;
    const root = document.documentElement;
    const set = () => root.style.setProperty('--btnrow-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--btnrow-h'); };
  }, []);

  const n = missing.length;
  const showList = n > 0 && (!phone || expanded);
  // Portalled to <body>: the animated screen wrapper uses transforms, which would
  // otherwise trap position: fixed inside the page.
  return createPortal(
    <div ref={barRef} className={cn('btn-row-float', rail && 'with-rail', state.consoleOpen && 'with-console')}>
      {n > 0 && (
        <div className={cn('btn-missing', phone && 'btn-missing--phone')} role="alert" key={blockKey}>
          <div className="btn-missing-head">
            <AlertCircle size={15} aria-hidden="true" />
            {phone
              ? <span className="btn-missing-lbl">{n === 1 ? '1 answer needed' : `${n} answers needed`}</span>
              : <span className="btn-missing-lbl">Before you continue:</span>}
            {phone && (
              <button type="button" className="btn-missing-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Hide' : 'Show'}
                {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
              </button>
            )}
          </div>
          {showList && (
            <ul className="btn-missing-items">
              {missing.slice(0, 6).map(m => (
                <li key={`${m.label}@${m.target ?? ''}`}>
                  <button type="button" onClick={() => { jumpTo(m.target); setExpanded(false); }}>{m.label}</button>
                </li>
              ))}
              {n > 6 && <li className="btn-missing-more">{n - 6} more</li>}
            </ul>
          )}
        </div>
      )}
      <div className="btn-row" style={style}>{children}</div>
    </div>,
    document.body,
  );
}
