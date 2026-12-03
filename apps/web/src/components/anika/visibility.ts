import { screenIndex } from '../../constants/screens';
import type { Flow, JourneyState } from '../../types/journey';

/** Is Anika Live shown on this screen? From loan details until the summary (not in director portals). */
export function anikaLiveVisible(state: Pick<JourneyState, 'consoleOpen' | 'currentScreen'>, flow: Flow): boolean {
  if (flow === 'director' || state.consoleOpen) return false;
  const i = state.currentScreen;
  return i >= screenIndex('loandetails') && i <= screenIndex('summary');
}
