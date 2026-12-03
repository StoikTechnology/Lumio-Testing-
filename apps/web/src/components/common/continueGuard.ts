import type { MissingItem } from '../../validations/screenRequirements';

/**
 * The current screen's own Continue checks (useGuardedContinue), so "choose and continue" (a double
 * click or Enter on a choice card, AppContext `advance`) knows what is still missing on screens
 * whose checks aren't in screenRequirements.ts. One screen is mounted at a time.
 */
let current: { missing: MissingItem[] } | null = null;

export function setScreenGuard(guard: { missing: MissingItem[] } | null): void {
  current = guard;
}

export function screenGuardMissing(): MissingItem[] {
  return current?.missing ?? [];
}
