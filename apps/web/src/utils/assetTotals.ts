/**
 * Totals of the assets the customer entered on the Assets screen (display only, no credit logic).
 * Values are read the same way the API maps them (app/aion/mapping.py `_applicant_assets`):
 * `marketValue` for property, otherwise `currentValue`, for every asset type that's switched on.
 */
import { num } from './format';
import type { JourneyState } from '../types/journey';

export interface AssetTotals {
  /** Sum of the values entered. */
  total: number;
  /** Sum of current balances on assets with "Is there a loan on this asset?" switched on. */
  owing: number;
  /** total − owing */
  net: number;
  /** Asset types switched on. */
  types: number;
  /** Assets with a value entered. */
  valued: number;
  /** Property loans carried over to Liabilities. */
  propertyLoans: number;
  /** Loans on other assets (not carried over). */
  otherLoans: number;
}

export function assetTotals(state: Pick<JourneyState, 'assets' | 'assetsData'>): AssetTotals {
  const t: AssetTotals = { total: 0, owing: 0, net: 0, types: 0, valued: 0, propertyLoans: 0, otherLoans: 0 };
  for (const [typeId, on] of Object.entries(state.assets ?? {})) {
    if (!on) continue;
    t.types += 1;
    for (const item of Object.values(state.assetsData?.[typeId]?.items ?? {})) {
      const value = num(item.marketValue ?? item.currentValue);
      if (value) t.valued += 1;
      t.total += value;
      if (item.financeEnabled) {
        t.owing += num(item.currentBalance);
        if (typeId === 'realestate') t.propertyLoans += 1;
        else t.otherLoans += 1;
      }
    }
  }
  t.net = t.total - t.owing;
  return t;
}
