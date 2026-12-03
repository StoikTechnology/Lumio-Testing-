import { useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AppContext } from './appContext';
import { SCREENS, setActiveFlow, nextIndex, prevIndex } from '../constants/screens';
import { missingFor } from '../validations/screenRequirements';
import { focusNextMissing, revealMissing } from '../components/forms/missingFields';
import { screenGuardMissing } from '../components/common/continueGuard';
import { syncScreen } from '../integrations/lumio/client';
import { useAssessment } from '../hooks/useAssessment';
import type { CustomerAssessment } from '../integrations/lumio/types';
import type { JourneyState, ItemGroup } from '../types/journey';
import type { AppContextValue, AppProviderProps, FieldUpdate } from '../types/app';

const initialState: JourneyState = {
  currentScreen: 0,
  // 'personal' | 'business' — chosen on the first screen; selects the journey flow
  loanUse: 'personal',
  // Set only inside a director's private portal (flow = 'director')
  flowOverride: null,
  flowComplete: false,
  // { screen, at } — set when Continue is pressed with mandatory items missing
  blocked: null,
  selectedLender: null,
  completedScreens: [],
  checkedEligibility: [],
  loanType: 'personal',
  vehicleCondition: 'new',
  // Material answers start unset and must be chosen (DS-7): '' / null = not answered yet.
  purchaseType: '',
  vehicleFound: null,
  // Vehicle data (RedBook / Glass's / Blue Flag via the backend, rego/VIN + PPSR)
  vehicle: null,            // the vehicle being bought
  tradeInVehicle: null,
  securityVehicle: null,    // secured personal loan
  securityType: 'unsecured',
  securityAssetType: 'vehicle',
  loanAmount: 25000,
  loanTerm: null,
  deposit: 5000,
  tradeIn: false,
  balloonPct: 0,
  purpose: 'debt',
  relationshipStatus: '',
  dependants: '',
  residency: '',
  employmentTypes: [],
  livingStatus: '',
  incomeTypes: [],
  sharedExpenses: false,
  sharedPct: 50,
  bankConnected: false,
  selectedBank: null,
  jointApplicant: false,
  // Joint applicant (asset loans, married / de facto, same address) — completes a private profile via secure link
  joint: { name: '', email: '', mobile: '', sameAddress: false, token: null, invite: null },
  // Partner's income helping with living expenses (personal loans)
  partnerSupport: null,     // null = not answered, true / false
  partner: { firstName: '', lastName: '', mobile: '', email: '', income: '', frequency: '' },
  firstName: '',
  middleName: '',
  noMiddleName: false,
  lastName: '',
  gender: '',
  mobile: '',
  email: '',
  checkedConsents: [],
  selectedServiceability: 'green',
  uploadedDocs: {},
  // assets[id] = true/false (card on/off)
  assets: {},
  // assetsData[assetId] = { nextId: N, items: { [itemId]: { ...fields } } }
  // Persists form values independently of card on/off state.
  assetsData: {},
  liabilities: {},
  // liabilitiesData[liabilityId] = { nextId: N, items: { [itemId]: { ...fields } } }
  // Mirrors assetsData pattern — persists field values + consolidate flag per item.
  liabilitiesData: {},
  // realEstateLinks[itemId] = { id, propertyType, lender, consolidate, ... }
  // Derived from assetsData.realestate — kept in sync by AssetsScreen.
  realEstateLinks: {},
  // Living expenses start empty: Anika's figures are a suggestion the customer confirms (DS-7).
  expenses: {},
  expensesConfirmed: false,
  // "I don't have any assets / debts" (PF-9): an explicit answer, not an empty screen.
  noAssets: false,
  noLiabilities: false,
  addressHistoryUnder3: false,
  employmentHistoryUnder3: false,
  dependantAges: [],

  // ── Captured for the assessment engines ──────────────────────────────────
  // incomeEntries[typeId] = { amount, frequency }   (Income screen)
  incomeEntries: {},
  // Profile screen (previously local-only state)
  dob: null,
  visaExpiry: null,
  addresses: [{ address: '', years: '', months: '', status: '' }],
  empHistory: {},
  // Expenses screen rent declaration
  rent: { amount: '', frequency: 'Monthly', sole: null },
  // Anika payslip extraction results (Documents screen) — as returned by the API's document upload
  payslips: [],
  // Staff console what-ifs only (simulated external data). The API ignores these in customer
  // estimates and saves: it uses the credit file, verified bank data and server pricing controls.
  bureauScore: null,
  bankConduct: 'clean',

  // ── Business (commercial) journey ─────────────────────────────────────────
  businessPurpose: 'workingcapital',    // unsecured business loan purpose
  equipmentClass: 'primary',
  gstOnPurchase: true,
  business: {
    structure: '', abn: '', acn: '', entityName: '', tradingName: '',
    abnStatus: '', abnRegisteredFrom: '', gstRegistered: null, gstRegisteredFrom: '',
    entityType: '', lookupSource: '', address: '', state: '', postcode: '',
    industry: '', industryCode: '', employees: '', turnoverBand: '', premises: '',
  },
  // directors: [{ id, name, role, shareholding, email, mobile, guarantor, isApplicant,
  //              token, invite: { status, sentAt, openedAt, completedAt } }]
  directors: [],
  businessFinancials: {
    turnover: '', netProfit: '', depreciation: '', interestPaid: '', addbacks: '',
    financialYearEnd: '2026', yearsTrading: '', basLodged: null, atoDebt: '', atoPlan: null,
  },
  businessAssets: [],        // [{ id, type, description, value }]
  businessLiabilities: [],   // [{ id, type, lender, balance, monthly, limit }]
  // Assessment console (backend view) visibility
  consoleOpen: import.meta.env.VITE_CONSOLE_DEFAULT_OPEN === 'on',
};


const isUpdater = <T,>(v: T | ((prev: T) => T)): v is (prev: T) => T => typeof v === 'function';

/**
 * AppProvider
 *  - default: the main application (consumer or business journey)
 *  - `persist` ({ load(), save(state), isolated? }) restores/saves state. The main
 *    app uses an in-memory snapshot (survives opening a director portal in the
 *    same tab); a director portal passes `initial` + an isolated store, so
 *    nothing in it is visible to the main application.
 */
export function AppProvider({ children, initial = null, persist = null, onScreenComplete = undefined }: AppProviderProps) {
  const onCompleteRef = useRef(onScreenComplete);
  useEffect(() => { onCompleteRef.current = onScreenComplete; }, [onScreenComplete]);
  const [state, setState] = useState<JourneyState>(() => {
    let saved: Partial<JourneyState> | null | undefined = null;
    if (persist) { try { saved = persist.load(); } catch { saved = null; } }
    const base: JourneyState = { ...initialState, ...(initial || {}), ...(saved || {}) };
    if (saved?.dob) base.dob = new Date(saved.dob);
    if (saved?.visaExpiry) base.visaExpiry = new Date(saved.visaExpiry);
    if (persist?.isolated) base.consoleOpen = false;
    return base;
  });
  const flow = state.flowOverride || (state.loanUse === 'business' ? 'business' : 'consumer');
  setActiveFlow(flow);

  useEffect(() => {
    if (persist) persist.save(state);
  }, [state, persist]);

  const updateState = useCallback<AppContextValue['updateState']>((updates) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // Set one key; accepts a value or an updater fn (prev => next).
  const setField = useCallback(<K extends keyof JourneyState>(key: K, valueOrFn: FieldUpdate<K>) => {
    setState(prev => ({
      ...prev,
      [key]: isUpdater(valueOrFn) ? valueOrFn(prev[key]) : valueOrFn,
    }));
  }, []);

  const goTo = useCallback((i: number) => {
    if (i < 0 || i >= SCREENS.length) return;
    setState(prev => {
      const completed = prev.completedScreens.includes(prev.currentScreen)
        ? prev.completedScreens
        : [...prev.completedScreens, prev.currentScreen];
      return { ...prev, currentScreen: i, completedScreens: completed, blocked: null };
    });
    window.scrollTo(0, 0);
  }, []);

  const assessRef = useRef<CustomerAssessment | null>(null);
  const stateRef = useRef<JourneyState | null>(null);
  const next = useCallback(() => {
    const cur = stateRef.current;
    const missing = cur ? missingFor(SCREENS[cur.currentScreen]?.id, cur, assessRef.current) : [];
    if (missing.length) {
      setState(prev => ({ ...prev, blocked: { screen: prev.currentScreen, at: Date.now() } }));
      // Mark every missing field inline, then scroll to and focus the first (BtnRow keeps the marks live).
      revealMissing(missing);
      return;
    }
    // Save this screen's answers via the Lumio API (engines of record → sections saved in Aion). A private
    // director / joint-applicant portal passes its own `onScreenComplete`.
    const screenId = cur ? SCREENS[cur.currentScreen]?.id : undefined;
    if (cur && onCompleteRef.current !== undefined) onCompleteRef.current?.(screenId, cur, assessRef.current);
    else if (cur && !cur.flowOverride) syncScreen(screenId, cur).catch(() => {});
    setState(prev => {
      const f = prev.flowOverride || (prev.loanUse === 'business' ? 'business' : 'consumer');
      const n = nextIndex(prev.currentScreen, f);
      const completed = prev.completedScreens.includes(prev.currentScreen)
        ? prev.completedScreens
        : [...prev.completedScreens, prev.currentScreen];
      if (n === null) return { ...prev, completedScreens: completed, flowComplete: true, blocked: null };
      return { ...prev, currentScreen: n, completedScreens: completed, blocked: null };
    });
    window.scrollTo(0, 0);
  }, []);

  // Choose and continue (double click / Enter on a single choice card): runs after the choice has rendered.
  const advanceReq = useRef<{ from: Element | null } | null>(null);
  const [advanceTick, setAdvanceTick] = useState(0);
  const advance = useCallback((from?: Element | null) => {
    advanceReq.current = { from: from ?? null };
    setAdvanceTick(t => t + 1);
  }, []);

  const prev = useCallback(() => {
    setState(s => {
      const f = s.flowOverride || (s.loanUse === 'business' ? 'business' : 'consumer');
      const p = prevIndex(s.currentScreen, f);
      return p === null ? s : { ...s, currentScreen: p };
    });
    window.scrollTo(0, 0);
  }, []);

  const toggleAsset = useCallback((id: string) => {
    setState(s => ({ ...s, assets: { ...s.assets, [id]: !s.assets[id] } }));
  }, []);

  const toggleLiability = useCallback((id: string) => {
    setState(s => ({ ...s, liabilities: { ...s.liabilities, [id]: !s.liabilities[id] } }));
  }, []);

  // ─── Asset form data ──────────────────────────────────────────────────────
  // Updates one or more fields on a specific item within an asset type.
  // Creates the asset type entry + item if they don't exist yet.
  const setAssetItemField = useCallback<AppContextValue['setAssetItemField']>((assetId, itemId, fields) => {
    setState(s => {
      const existing: ItemGroup = s.assetsData[assetId] ?? { nextId: 2, items: {} };
      return {
        ...s,
        assetsData: {
          ...s.assetsData,
          [assetId]: {
            ...existing,
            items: {
              ...existing.items,
              [itemId]: { ...existing.items[itemId], ...fields },
            },
          },
        },
      };
    });
  }, []);

  // Appends a new empty item. The new item's ID equals the current nextId.
  const addAssetItem = useCallback<AppContextValue['addAssetItem']>((assetId) => {
    setState(s => {
      const existing: ItemGroup = s.assetsData[assetId] ?? { nextId: 2, items: { 1: {} } };
      const newId = existing.nextId;
      return {
        ...s,
        assetsData: {
          ...s.assetsData,
          [assetId]: {
            nextId: newId + 1,
            items: { ...existing.items, [newId]: {} },
          },
        },
      };
    });
  }, []);

  // Removes a specific item from an asset type's items map.
  const removeAssetItem = useCallback<AppContextValue['removeAssetItem']>((assetId, itemId) => {
    setState(s => {
      const existing = s.assetsData[assetId];
      if (!existing) return s;
      const { [itemId]: _dropped, ...restItems } = existing.items;
      return {
        ...s,
        assetsData: {
          ...s.assetsData,
          [assetId]: { ...existing, items: restItems },
        },
      };
    });
  }, []);

  // ─── Liability form data ──────────────────────────────────────────────────
  const setLiabilityItemField = useCallback<AppContextValue['setLiabilityItemField']>((liabilityId, itemId, fields) => {
    setState(s => {
      const existing: ItemGroup = s.liabilitiesData[liabilityId] ?? { nextId: 2, items: {} };
      return {
        ...s,
        liabilitiesData: {
          ...s.liabilitiesData,
          [liabilityId]: {
            ...existing,
            items: {
              ...existing.items,
              [itemId]: { ...existing.items[itemId], ...fields },
            },
          },
        },
      };
    });
  }, []);

  const addLiabilityItem = useCallback<AppContextValue['addLiabilityItem']>((liabilityId) => {
    setState(s => {
      const existing: ItemGroup = s.liabilitiesData[liabilityId] ?? { nextId: 2, items: { 1: {} } };
      const newId = existing.nextId;
      return {
        ...s,
        liabilitiesData: {
          ...s.liabilitiesData,
          [liabilityId]: {
            nextId: newId + 1,
            items: { ...existing.items, [newId]: {} },
          },
        },
      };
    });
  }, []);

  const removeLiabilityItem = useCallback<AppContextValue['removeLiabilityItem']>((liabilityId, itemId) => {
    setState(s => {
      const existing = s.liabilitiesData[liabilityId];
      if (!existing) return s;
      const { [itemId]: _dropped, ...restItems } = existing.items;
      return {
        ...s,
        liabilitiesData: {
          ...s.liabilitiesData,
          [liabilityId]: { ...existing, items: restItems },
        },
      };
    });
  }, []);

  // ─── Real estate ↔ Liabilities linking ───────────────────────────────────
  const setRealEstateLink = useCallback<AppContextValue['setRealEstateLink']>((itemId, data) => {
    setState(s => ({
      ...s,
      realEstateLinks: { ...s.realEstateLinks, [itemId]: { id: itemId, ...data } },
    }));
  }, []);

  const removeRealEstateLink = useCallback<AppContextValue['removeRealEstateLink']>((itemId) => {
    setState(s => {
      const { [itemId]: _dropped, ...rest } = s.realEstateLinks;
      return { ...s, realEstateLinks: rest };
    });
  }, []);

  const clearRealEstateLinks = useCallback(() => {
    setState(s => ({ ...s, realEstateLinks: {} }));
  }, []);

  // Updates specific fields on an existing realEstateLink (e.g. consolidate flag).
  const setRealEstateLinkField = useCallback<AppContextValue['setRealEstateLinkField']>((itemId, fields) => {
    setState(s => {
      const existing = s.realEstateLinks[itemId];
      if (!existing) return s;
      return {
        ...s,
        realEstateLinks: {
          ...s.realEstateLinks,
          [itemId]: { ...existing, ...fields },
        },
      };
    });
  }, []);

  // ─── Other actions ────────────────────────────────────────────────────────
  const toggleConsent = useCallback<AppContextValue['toggleConsent']>((idx) => {
    setState(s => {
      const checked = s.checkedConsents.includes(idx)
        ? s.checkedConsents.filter(i => i !== idx)
        : [...s.checkedConsents, idx];
      return { ...s, checkedConsents: checked };
    });
  }, []);

  const toggleIncomeType = useCallback<AppContextValue['toggleIncomeType']>((id) => {
    setState(s => {
      const active = s.incomeTypes.includes(id)
        ? s.incomeTypes.filter(t => t !== id)
        : [...s.incomeTypes, id];
      return { ...s, incomeTypes: active };
    });
  }, []);

  const stepExpense = useCallback<AppContextValue['stepExpense']>((id, delta) => {
    setState(s => ({
      ...s,
      expenses: { ...s.expenses, [id]: Math.max(0, (s.expenses[id] || 0) + delta) },
    }));
  }, []);

  const toggleDependantAge = useCallback<AppContextValue['toggleDependantAge']>((age) => {
    setState(s => {
      const ages = s.dependantAges.includes(age)
        ? s.dependantAges.filter(a => a !== age)
        : [...s.dependantAges, age];
      return { ...s, dependantAges: ages };
    });
  }, []);

  const toggleEmploymentType = useCallback<AppContextValue['toggleEmploymentType']>((id) => {
    setState(s => {
      const current = s.employmentTypes;
      let types: string[];
      if (id === 'not-employed') {
        types = current.includes(id) ? [] : [id];
      } else {
        const without = current.filter(t => t !== 'not-employed');
        types = without.includes(id)
          ? without.filter(t => t !== id)
          : [...without, id];
      }
      return { ...s, employmentTypes: types };
    });
  }, []);

  // Live assessment from the Lumio API (Python engines) — debounced, keeps the last result while updating.
  const live = useAssessment(state, { main: !persist?.isolated });
  const assessment = live.customer;
  useEffect(() => { assessRef.current = assessment; stateRef.current = state; }, [assessment, state]);

  useEffect(() => {
    const req = advanceReq.current;
    if (!req) return;
    advanceReq.current = null;
    const missing = [...missingFor(SCREENS[state.currentScreen]?.id, state, assessment), ...screenGuardMissing()];
    // Other answers still needed: go to the next one instead of showing errors.
    if (missing.length) { focusNextMissing(missing, req.from); return; }
    // The screen's own Continue (BtnRow), so its guarded checks, labels and saves all still apply.
    // A screen without one (for example no matches) doesn't move on.
    const btn = document.querySelector<HTMLButtonElement>('.btn-row-float .btn-nav-next');
    if (btn && !btn.disabled) btn.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per request, on the state it rendered with
  }, [advanceTick]);

  const value: AppContextValue = {
    state,
    flow,
    assessment,
    staffAssessment: live.staff,
    estimate: { status: live.status, updating: live.updating, error: live.error, staffError: live.staffError, refresh: live.refresh },
    updateState,
    setField,
    goTo,
    next,
    prev,
    advance,
    toggleAsset,
    toggleLiability,
    setAssetItemField,
    addAssetItem,
    removeAssetItem,
    setLiabilityItemField,
    addLiabilityItem,
    removeLiabilityItem,
    setRealEstateLink,
    removeRealEstateLink,
    clearRealEstateLinks,
    setRealEstateLinkField,
    toggleConsent,
    toggleIncomeType,
    stepExpense,
    toggleDependantAge,
    toggleEmploymentType,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
