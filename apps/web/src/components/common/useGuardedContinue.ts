import { useEffect, useState } from 'react';
import type { MissingItem } from '../../validations/screenRequirements';
import { revealMissing } from '../forms/missingFields';
import { setScreenGuard } from './continueGuard';

/* ── Guarded Continue: never silently disabled (DS-10) ─────────────────────────────────────── */

/**
 * For screens whose Continue depends on local checks that aren't in screenRequirements.ts:
 * instead of disabling Continue, pass the missing items here and the returned props to BtnRow.
 *
 *   const guard = useGuardedContinue(missing, next);
 *   <BtnRow missing={guard.missing} blockedAt={guard.blockedAt}>
 *     <BtnPrimary onClick={guard.onContinue}>Continue →</BtnPrimary>
 *   </BtnRow>
 */
export function useGuardedContinue(missing: MissingItem[], onContinue: () => void) {
  const [blockedAt, setBlockedAt] = useState<number | null>(null);
  // Published for "choose and continue" (AppContext advance): what this screen still needs.
  useEffect(() => { setScreenGuard({ missing }); }, [missing]);
  useEffect(() => () => setScreenGuard(null), []);
  const handler = () => {
    if (missing.length) {
      setBlockedAt(Date.now());
      revealMissing(missing);
      return;
    }
    setBlockedAt(null);
    onContinue();
  };
  return { onContinue: handler, missing, blockedAt: missing.length ? blockedAt : null };
}
