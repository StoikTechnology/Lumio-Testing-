/**
 * A what-if from the customer view (recommendation.whatIfs) → the journey answers it changes. Pure:
 * the API decides what to change and how many loan options would then fit; this only applies it.
 */
import { num } from '../../utils/format';
import type { CustomerWhatIf } from '../../integrations/lumio/types';
import type { ItemGroup, JourneyPatch, JourneyState } from '../../types/journey';

/** The debts (not home loans) with a balance, marked to be paid out by this loan. */
export function consolidateAll(data: JourneyState['liabilitiesData']): JourneyState['liabilitiesData'] {
  const out: JourneyState['liabilitiesData'] = {};
  for (const [type, group] of Object.entries(data)) {
    if (type === 'homeloan') { out[type] = group; continue; }
    const items: ItemGroup['items'] = {};
    for (const [id, item] of Object.entries(group.items)) items[id] = num(item.currentBalance) > 0 ? { ...item, consolidate: true } : item;
    out[type] = { ...group, items };
  }
  return out;
}

export function patchFor(w: CustomerWhatIf, state: JourneyState): JourneyPatch {
  const p: JourneyPatch = {};
  if (w.patch.loanAmount != null) p.loanAmount = w.patch.loanAmount;
  if (w.patch.deposit != null) p.deposit = w.patch.deposit;
  if (w.patch.loanTerm != null) p.loanTerm = w.patch.loanTerm;
  if (w.patch.jointApplicant != null) p.jointApplicant = w.patch.jointApplicant;
  if (w.consolidateDebts) p.liabilitiesData = consolidateAll(state.liabilitiesData);
  return p;
}

