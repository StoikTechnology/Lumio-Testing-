/**
 * Every screen in the app, in order. `flows` says which journeys show it:
 *   consumer — personal-use applications
 *   business — commercial applications (ABN holders)
 *   director — the private portal each director opens from their secure link
 * Navigation (next/prev/goTo) and the sidebar skip screens outside the active flow.
 * Keep profile → privacy contiguous: the director portal runs exactly that run.
 * src/screens/registry.js maps each id to its component.
 */
import screensData from '@contracts/reference-data/screens.json';
import type { Flow } from '../types/journey';

/** One screen of the journey (contracts/reference-data/screens.json). */
export interface ScreenDef {
  id: string;
  label: string;
  group: string;
  flows: string[];
}
export type FlowScreen = ScreenDef & { index: number };

const C: Flow = 'consumer';
/** Source of truth: contracts/reference-data/screens.json (shared with the Python API). */
export const SCREENS: ScreenDef[] = screensData.screens;

/** Active flow, set by AppProvider on every render (one provider per page). */
let activeFlow: Flow = C;
export function setActiveFlow(flow: Flow): void { activeFlow = flow; }
export function getActiveFlow(): Flow { return activeFlow; }

export const inFlow = (screen: ScreenDef, flow: Flow = activeFlow): boolean => screen.flows.includes(flow);
export const flowScreens = (flow: Flow = activeFlow): FlowScreen[] => SCREENS.map((s, i) => ({ ...s, index: i })).filter(s => inFlow(s, flow));
export const screenIndex = (id: string): number => SCREENS.findIndex(s => s.id === id);

/** Returns the 1-based step number of a screen within the active flow. */
export function getStep(id: string, flow: Flow = activeFlow): number {
  const list = flowScreens(flow);
  const idx = list.findIndex((s) => s.id === id);
  return idx === -1 ? 1 : idx + 1;
}

/** Next / previous screen index within a flow (null when none). */
export function nextIndex(from: number, flow: Flow = activeFlow): number | null {
  for (let i = from + 1; i < SCREENS.length; i++) if (inFlow(SCREENS[i], flow)) return i;
  return null;
}
export function prevIndex(from: number, flow: Flow = activeFlow): number | null {
  for (let i = from - 1; i >= 0; i--) if (inFlow(SCREENS[i], flow)) return i;
  return null;
}

export const TRUST_SIDEBAR = screensData.trustSidebar;
