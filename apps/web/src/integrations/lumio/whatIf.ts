import { toWire } from '../wire';
import type { JourneyState } from '../../types/journey';
import type { StaffWhatIf } from './types';

/** The console's simulated external data, sent as what-ifs (never part of a customer estimate).
 * The bank setting is sent whenever the console set it — including "not connected" (false). */
export function whatIfFrom(state: JourneyState): StaffWhatIf {
  const out: StaffWhatIf = {};
  if (typeof state.bureauScore === 'number') out.bureauScore = state.bureauScore;
  if (state.bankWhatIf || state.bankConnected) {
    out.bankConnected = !!state.bankConnected;
    if (state.bankConnected) out.bankConduct = state.bankConduct || 'clean';
  }
  // Demo payslips (no server document) — uploaded ones are read from the application on the server.
  const slips = (state.payslips || []).filter(p => !p.documentId);
  if (slips.length) out.payslips = toWire({ payslips: slips }).payslips as StaffWhatIf['payslips'];
  return out;
}
