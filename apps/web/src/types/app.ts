/**
 * APP CONTEXT VALUE — what `useApp()` returns (see context/AppContext.tsx).
 */
import type { ReactNode } from 'react';
import type { Assessment } from './assessment';
import type { CustomerAssessment } from '../integrations/lumio/types';
import type { EstimateStatus } from '../hooks/useAssessment';
import type { Flow, ItemFields, JourneyPatch, JourneyState, RealEstateLink } from './journey';

/** The full staff assessment (console) and the customer's view of it (journey) — both from the API. */
export type { Assessment, CustomerAssessment };

/** State of the live estimate (hooks/useAssessment.ts). */
export interface EstimateState {
  status: EstimateStatus;
  /** A newer estimate is on its way; the current one stays on screen. */
  updating: boolean;
  /** Last request failed — retrying automatically. */
  error: string | null;
  /** Staff console sign-in problem (staff build only). */
  staffError: string | null;
  /** Re-run now (after a server-side change). */
  refresh: () => void;
}

/** Key of an item inside an asset / liability group (`items[itemId]`). */
export type ItemId = string | number;

/** A value for one JourneyState key, or an updater (prev => next). */
export type FieldUpdate<K extends keyof JourneyState> = JourneyState[K] | ((prev: JourneyState[K]) => JourneyState[K]);

/** Called when Continue completes a screen (director / joint portals send to their own API). */
export type ScreenCompleteHandler = (screenId: string | undefined, state: JourneyState, assessment: CustomerAssessment | null) => void;

/** Restores / saves journey state (in-memory snapshot, or an isolated portal store). */
export interface JourneyPersist {
  load(): Partial<JourneyState> | null | undefined;
  save(state: JourneyState): void;
  /** Isolated stores (portals) never use the staff console. */
  isolated?: boolean;
}

export interface AppProviderProps {
  children?: ReactNode;
  initial?: Partial<JourneyState> | null;
  persist?: JourneyPersist | null;
  onScreenComplete?: ScreenCompleteHandler | null;
}

export interface AppContextValue {
  state: JourneyState;
  flow: Flow;
  /** Customer view of the live API assessment — null until the first estimate arrives. */
  assessment: CustomerAssessment | null;
  /** Full staff assessment (staff build, signed in to the console) — null otherwise. */
  staffAssessment: Assessment | null;
  estimate: EstimateState;

  /** Shallow-merge a patch into state. */
  updateState: (updates: JourneyPatch) => void;
  /** Set one key; accepts a value or an updater fn (prev => next). */
  setField: <K extends keyof JourneyState>(key: K, valueOrFn: FieldUpdate<K>) => void;

  goTo: (index: number) => void;
  next: () => void;
  prev: () => void;
  /**
   * Choose and move on (double click or Enter on a single choice card). After the choice renders:
   * when every mandatory item on the screen is answered it presses the screen's own Continue
   * (so its guarded checks still run); otherwise it scrolls to and focuses the next unanswered
   * question, without marking anything as missing. `from` is the card that was chosen.
   */
  advance: (from?: Element | null) => void;

  toggleAsset: (id: string) => void;
  toggleLiability: (id: string) => void;

  setAssetItemField: (assetId: string, itemId: ItemId, fields: ItemFields) => void;
  addAssetItem: (assetId: string) => void;
  removeAssetItem: (assetId: string, itemId: ItemId) => void;
  setLiabilityItemField: (liabilityId: string, itemId: ItemId, fields: ItemFields) => void;
  addLiabilityItem: (liabilityId: string) => void;
  removeLiabilityItem: (liabilityId: string, itemId: ItemId) => void;

  setRealEstateLink: (itemId: ItemId, data: RealEstateLink) => void;
  removeRealEstateLink: (itemId: ItemId) => void;
  clearRealEstateLinks: () => void;
  setRealEstateLinkField: (itemId: ItemId, fields: Partial<RealEstateLink>) => void;

  toggleConsent: (index: number) => void;
  toggleIncomeType: (id: string) => void;
  stepExpense: (id: string, delta: number) => void;
  toggleDependantAge: (age: string | number) => void;
  toggleEmploymentType: (id: string) => void;
}
