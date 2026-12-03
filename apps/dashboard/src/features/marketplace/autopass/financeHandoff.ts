import { memberStorage } from "@/shared/member/memberData";
/**
 * Hand-off from the showroom to the Lumio finance application. In production this is an
 * Application & Journey API call (attach vehicle to application, emit `vehicle.sent_to_broker`);
 * the preview keeps the latest hand-off in localStorage so My Loans can show it.
 */
export interface FinanceHandoff {
  dealId: string;
  title: string;
  priceCents: number;
  dealer: string;
  broker: string;
  sentAt: string;
}

const KEY = "lumio:finance-handoff";
export const HANDOFF_EVENT = "lumio:finance-handoff";

export function recordFinanceHandoff(h: Omit<FinanceHandoff, "sentAt">) {
  try {
    memberStorage().setItem(KEY, JSON.stringify({ ...h, sentAt: new Date().toISOString() }));
    window.dispatchEvent(new Event(HANDOFF_EVENT));
  } catch {
    /* preview only */
  }
}

export function readFinanceHandoff(): FinanceHandoff | null {
  try {
    const raw = memberStorage().getItem(KEY);
    return raw ? (JSON.parse(raw) as FinanceHandoff) : null;
  } catch {
    return null;
  }
}
