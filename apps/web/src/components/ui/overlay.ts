import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Shared overlay bookkeeping for Sheet / Modal, the date picker and the nav drawer.
 *
 * While any overlay is open, <body data-overlay-open> is set; global.css uses it to hide the
 * Anika button, FloatingScrollNav and the floating BtnRow so nothing floats over a dialog.
 * Overlays form a stack: Escape and the focus trap belong to the topmost one only.
 */
const stack: symbol[] = [];
let scrollLocks = 0;
let savedOverflow = '';

function sync() {
  if (typeof document === 'undefined') return;
  if (stack.length) document.body.setAttribute('data-overlay-open', String(stack.length));
  else document.body.removeAttribute('data-overlay-open');
}

/** Is this overlay the topmost one (so it should react to Escape)? */
export function isTopOverlay(id: symbol): boolean {
  return stack[stack.length - 1] === id;
}

/**
 * Registers an open overlay. Returns its id (stable for the component's life).
 * `lockScroll` stops the page behind from scrolling (dialogs and sheets; not small popovers).
 */
export function useOverlay(open: boolean, { lockScroll = false }: { lockScroll?: boolean } = {}): symbol {
  const [id] = useState<symbol>(() => Symbol('overlay'));
  useEffect(() => {
    if (!open) return undefined;
    stack.push(id);
    sync();
    if (lockScroll) {
      if (scrollLocks++ === 0) {
        savedOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    }
    return () => {
      const i = stack.lastIndexOf(id);
      if (i >= 0) stack.splice(i, 1);
      sync();
      if (lockScroll && --scrollLocks === 0) document.body.style.overflow = savedOverflow;
    };
  }, [open, lockScroll, id]);
  return id;
}

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', 'summary',
  '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Visible, focusable descendants in DOM order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(el => !el.hasAttribute('inert') && el.getClientRects().length > 0);
}

/** Keeps Tab / Shift+Tab inside `root`. Call from a keydown handler. */
export function trapTab(e: KeyboardEvent | ReactKeyboardEvent, root: HTMLElement | null) {
  if (e.key !== 'Tab' || !root) return;
  const items = focusables(root);
  if (!items.length) { e.preventDefault(); root.focus(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
