import { useAppOptional } from '../../context/appContext';

/** Tooltip on every card that chooses and continues on a double click. */
export const ADVANCE_HINT = 'Double click to choose and continue';
/** Screen reader description of the same (keyboard: Enter). */
export const ADVANCE_KEY_HINT = 'Press Enter to choose and continue.';

/**
 * "Choose and continue" for a single choice card (double click or Enter). Returns null when it
 * doesn't apply: outside the journey, when switched off, or inside a dialog (choosing there must
 * never move the screen on behind it). Call it after the card's own select.
 */
export function useChoiceAdvance(enabled = true): ((from: Element | null) => void) | null {
  const app = useAppOptional();
  if (!app || !enabled) return null;
  return (from: Element | null) => {
    if (from?.closest('[role="dialog"]')) return;
    app.advance(from);
  };
}
