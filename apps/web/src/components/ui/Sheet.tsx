import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { focusables, isTopOverlay, trapTab, useOverlay } from './overlay';
import './Sheet.css';

export type SheetVariant = 'modal' | 'sheet' | 'drawer';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /**
   * modal  – centred dialog on tablet and desktop, bottom sheet on phone (default).
   * sheet  – bottom sheet at every width (max 560px wide, centred).
   * drawer – full height panel from the left (navigation).
   */
  variant?: SheetVariant;
  /** Dialog heading (also its accessible name). Omit only when `header` or `ariaLabel` names it. */
  title?: ReactNode;
  /** Small line under the title. */
  description?: ReactNode;
  /** Replaces the default header (title, description, close button). */
  header?: ReactNode;
  /** Accessible name when there is no visible title. */
  ariaLabel?: string;
  /** Sticky footer (actions). */
  footer?: ReactNode;
  children?: ReactNode;
  /** Extra class on the panel (keep screen specific classes for styling and tests). */
  className?: string;
  /** Extra class on the scrim. */
  scrimClassName?: string;
  /** Class on the close button (default "sheet-close"). */
  closeClassName?: string;
  /** Show the × close button (default true). */
  showClose?: boolean;
  closeLabel?: string;
  /** Element to focus when opened (default: the first focusable element in the body, else the panel). */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Max width of a modal: sm 420, md 520 (default), lg 680. */
  size?: 'sm' | 'md' | 'lg';
  style?: CSSProperties;
}

/**
 * The one overlay primitive: Sheet / Modal / Drawer.
 *
 * - Portals to <body>, so transformed or animated parents never trap it (DS-2).
 * - Opaque surface (--surface-sheet) over a --scrim; z-index --z-overlay (DS-1, DS-3).
 * - Focus moves in on open, Tab is trapped, Escape and the scrim close it, and focus returns
 *   to whatever opened it (DS-20, a11y).
 * - While open, the Anika button, FloatingScrollNav and BtnRow are hidden and the page can't scroll.
 * - Bottom sheet on phone. Animations respect prefers-reduced-motion (Sheet.css).
 */
export function Sheet({
  open, onClose, variant = 'modal', title, description, header, ariaLabel, footer, children,
  className, scrimClassName, closeClassName = 'sheet-close', showClose = true, closeLabel = 'Close',
  initialFocus, size = 'md', style,
}: SheetProps) {
  const id = useOverlay(open, { lockScroll: true });
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // Focus in on open, back to the opener on close.
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const target = initialFocus?.current
        ?? (bodyRef.current && focusables(bodyRef.current)[0])
        ?? panel;
      target.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open, initialFocus]);

  // Escape closes the topmost overlay only.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopOverlay(id)) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, id]);

  if (!open || typeof document === 'undefined') return null;

  const named = title !== undefined && title !== null;
  return createPortal(
    <div className={cn('sheet-root', `sheet-root--${variant}`)}>
      <div className={cn('sheet-scrim', scrimClassName)} onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className={cn('sheet-panel', `sheet-panel--${variant}`, `sheet-panel--${size}`, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={named ? titleId : undefined}
        aria-label={named ? undefined : ariaLabel}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        style={style}
        onKeyDown={e => trapTab(e, panelRef.current)}
      >
        {variant !== 'drawer' && <div className="sheet-handle" aria-hidden="true" />}
        {header ?? ((named || showClose) && (
          <div className="sheet-header">
            <div className="sheet-heading">
              {named && <h2 id={titleId} className="sheet-title">{title}</h2>}
              {description && <p id={descId} className="sheet-desc">{description}</p>}
            </div>
            {showClose && (
              <button type="button" className={cn('sheet-close-btn', closeClassName)} onClick={onClose} aria-label={closeLabel}>
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
        <div ref={bodyRef} className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** A centred dialog on tablet and desktop (bottom sheet on phone). Same API as Sheet. */
export function Modal(props: Omit<SheetProps, 'variant'>) {
  return <Sheet {...props} variant="modal" />;
}

/** Close button for a custom `header` (same look, 44px tap target). */
export function SheetCloseButton({ onClose, label = 'Close', className }: { onClose: () => void; label?: string; className?: string }) {
  return (
    <button type="button" className={cn('sheet-close-btn', className)} onClick={onClose} aria-label={label}>
      <X size={18} aria-hidden="true" />
    </button>
  );
}
