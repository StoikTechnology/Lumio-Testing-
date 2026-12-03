/**
 * Inline errors after a blocked Continue (DS-9).
 *
 * The screen rules (validations/screenRequirements.ts) return MissingItems with a `target` CSS selector.
 * `markMissing` marks each target invalid (.field-invalid on a control, .field-invalid-group on a
 * container such as a choice grid), adds an inline message under it (.field-missing-msg, --red-text)
 * and links it with aria-invalid / aria-describedby. Marks are re-synced as the customer completes
 * fields (BtnRow does this live) and removed when nothing is missing.
 *
 * Screen engineers: give each required field a stable target (an id on the input, or a
 * data-req="..." on its container) and list it in screenRequirements.ts; this module does the rest.
 */
export interface MissingTarget {
  label: string;
  target?: string;
}

const MSG_ATTR = 'data-missing-for';
const MARK_ATTR = 'data-missing-mark';
const CONTROL = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea, button.dp__trigger';
const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="radio"], [role="checkbox"]';
/** Wrappers that draw the visible box around a control (the red border goes on these). */
/** Where the inline message goes after (a wrapper that holds the control and its extra buttons). */
const ANCHOR = '.dp, .phone-field, .money-field';
const BOX = '.ca-phone-control, .profile-phone-control, .phone-input, .money-input, .range-field, .ca-inp-wrap';

function find(target: string | undefined): HTMLElement | null {
  if (!target) return null;
  try {
    const all = Array.from(document.querySelectorAll<HTMLElement>(target));
    return all.find(el => el.getClientRects().length > 0) ?? all[0] ?? null;
  } catch {
    return null;
  }
}

const safeId = (s: string) => `missing-${s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'field'}`;

interface Resolved { key: string; host: HTMLElement; control: HTMLElement | null; isControl: boolean; labels: string[] }

function resolve(items: MissingTarget[]): Resolved[] {
  const byKey = new Map<string, Resolved>();
  for (const item of items) {
    const el = find(item.target);
    if (!el || !item.target) continue;
    const existing = byKey.get(item.target);
    if (existing) { existing.labels.push(item.label); continue; }
    const isControl = el.matches(CONTROL);
    const control = isControl ? el : el.querySelector<HTMLElement>(CONTROL) ?? el.querySelector<HTMLElement>(FOCUSABLE);
    byKey.set(item.target, { key: item.target, host: el, control, isControl, labels: [item.label] });
  }
  return [...byKey.values()];
}

/** Removes every inline mark and message added by markMissing. */
export function clearMissingMarks(): void {
  document.querySelectorAll(`[${MSG_ATTR}]`).forEach(n => n.remove());
  document.querySelectorAll<HTMLElement>(`[${MARK_ATTR}]`).forEach(el => {
    el.classList.remove('field-invalid', 'field-invalid-group');
    if (el.getAttribute(MARK_ATTR) === 'control') {
      el.removeAttribute('aria-invalid');
      const ids = (el.getAttribute('aria-describedby') || '').split(' ').filter(id => id && !id.startsWith('missing-'));
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
    }
    el.removeAttribute(MARK_ATTR);
  });
}

/**
 * Marks the missing fields (replacing any previous marks). Returns the first field's focus target
 * in page order, or null when none of the targets is on the page.
 */
export function markMissing(items: MissingTarget[]): HTMLElement | null {
  clearMissingMarks();
  const resolved = resolve(items);
  for (const r of resolved) {
    const id = safeId(r.key);
    const box = r.isControl ? (r.host.closest<HTMLElement>(BOX) ?? r.host) : r.host;
    box.classList.add(r.isControl ? 'field-invalid' : 'field-invalid-group');
    box.setAttribute(MARK_ATTR, box === r.control ? 'control' : 'box');
    if (r.control && r.control !== box && r.control.matches(CONTROL)) r.control.setAttribute(MARK_ATTR, 'control');
    if (r.control?.matches(CONTROL)) {
      r.control.setAttribute('aria-invalid', 'true');
      const ids = new Set((r.control.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(id);
      r.control.setAttribute('aria-describedby', [...ids].join(' '));
    }
    // Skip our message when the field already shows its own validation message.
    const wrap = box.closest('.fld') ?? box.parentElement;
    if (wrap?.querySelector('.field-validation-error, .phone-input-error')) continue;
    const msg = document.createElement('div');
    msg.className = 'field-missing-msg';
    msg.id = id;
    msg.setAttribute(MSG_ATTR, r.key);
    msg.textContent = r.labels.join('. ');
    (box.closest<HTMLElement>(ANCHOR) ?? box).insertAdjacentElement('afterend', msg);
  }
  const first = resolved
    .map(r => r.control ?? r.host)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
  return first ?? null;
}

/** Marks the missing fields, then scrolls to and focuses the first one. */
export function revealMissing(items: MissingTarget[]): void {
  const first = markMissing(items);
  if (!first) return;
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  first.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  if (typeof first.focus === 'function') first.focus({ preventScroll: true });
}

/** Scrolls to and focuses one target (the "Before you continue" list). */
export function jumpTo(target: string | undefined): void {
  const el = find(target);
  if (!el) return;
  const control = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE) ?? el;
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  control.focus({ preventScroll: true });
}

/**
 * "Choose and continue" with answers still missing: scroll to and focus the next unanswered question
 * after `from` (in page order, else the first), without marking anything as missing.
 */
export function focusNextMissing(items: MissingTarget[], from?: Element | null): void {
  const targets = resolve(items)
    .map(r => r.control ?? r.host)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (!targets.length) return;
  const after = from ? targets.find(t => !from.contains(t) && !!(from.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) : undefined;
  const el = after ?? targets[0];
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  el.focus({ preventScroll: true });
}
