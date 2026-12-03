/**
 * Member accounts and sessions for the dashboard.
 *
 * DEMO STORAGE: accounts, sessions and member data are kept in this browser's localStorage so the journey and the
 * dashboard work together without a server. LIVE (lumio-config.js runtime "api"): codes, sessions and member data
 * come from the Lumio API (liveApi.ts), and this store only mirrors them in the tab's sessionStorage.
 */
import {
  buildMemberRecord,
  memberStorage,
  handoffContact,
  normaliseEmail,
  normaliseMobile,
  readHandoff,
  type JourneyHandoff,
  type MemberRecord,
} from "@/shared/member/memberData";

export interface MemberAccount {
  memberId: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  createdAt: string;
  lastSignInAt: string | null;
}

export type MemberSignInMethod = "Email OTP" | "Phone OTP" | "Google SSO" | "Microsoft SSO";

const ACCOUNTS_KEY = "lumio.member.accounts.v1";
const SESSION_KEY = "lumio.member.session.v1";
const dataKey = (memberId: string) => `lumio.member.data.v1.${memberId}`;
const SESSION_HOURS = 12;
export const MEMBER_EVENT = "lumio:member-updated";

const store = {
  get<T>(key: string): T | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = memberStorage().getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try { memberStorage().setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: the session still works in memory */ }
  },
  remove(key: string) {
    try { memberStorage().removeItem(key); } catch { /* nothing to remove */ }
  },
};

const accounts = () => store.get<MemberAccount[]>(ACCOUNTS_KEY) ?? [];
const saveAccounts = (list: MemberAccount[]) => store.set(ACCOUNTS_KEY, list);
const notify = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(MEMBER_EVENT)); };

/** Find an account by email address or Australian mobile number. */
export function findAccount(identifier: string): MemberAccount | null {
  const value = identifier.trim();
  if (!value) return null;
  if (value.includes("@")) return accounts().find((account) => normaliseEmail(account.email) === normaliseEmail(value)) ?? null;
  const mobile = normaliseMobile(value);
  return mobile.length >= 8 ? accounts().find((account) => normaliseMobile(account.mobile) === mobile) ?? null : null;
}

export const latestAccount = () => [...accounts()].sort((a, b) => (b.lastSignInAt ?? b.createdAt).localeCompare(a.lastSignInAt ?? a.createdAt))[0] ?? null;

/** The application saved by the journey on this device, if it belongs to this account (same email or mobile). */
function handoffFor(account: Pick<MemberAccount, "email" | "mobile">): JourneyHandoff | null {
  const handoff = readHandoff();
  if (!handoff) return null;
  const contact = handoffContact(handoff);
  const sameEmail = contact.email && normaliseEmail(contact.email) === normaliseEmail(account.email);
  const sameMobile = contact.mobile && normaliseMobile(contact.mobile) === normaliseMobile(account.mobile);
  return sameEmail || sameMobile ? handoff : null;
}

/** The journey's application details waiting to be added to an account, with the contact details to prefill sign-up. */
export function pendingJourney() {
  const handoff = readHandoff();
  if (!handoff) return null;
  const contact = handoffContact(handoff);
  if (!contact.email && !contact.mobile) return null;
  const account = findAccount(contact.email) ?? findAccount(contact.mobile);
  return { handoff, contact, account };
}

const newMemberId = () => `LUM-${String(Math.floor(10000 + Math.random() * 90000))}`;

export function createAccount(details: { firstName: string; lastName: string; email: string; mobile: string }): MemberAccount {
  const existing = findAccount(details.email) ?? findAccount(details.mobile);
  if (existing) return existing;
  let memberId = newMemberId();
  while (accounts().some((account) => account.memberId === memberId)) memberId = newMemberId();
  const account: MemberAccount = {
    memberId,
    firstName: details.firstName.trim(),
    lastName: details.lastName.trim(),
    email: details.email.trim(),
    mobile: details.mobile.trim(),
    createdAt: new Date().toISOString(),
    lastSignInAt: null,
  };
  saveAccounts([...accounts(), account]);
  return account;
}

/**
 * Bring the journey's latest answers into the member's data. Runs at sign-up and at every sign-in, so a member who
 * changes their application and signs in again sees the update. Returns whether anything new was added.
 */
export function syncFromJourney(account: MemberAccount): { record: MemberRecord; updated: boolean } {
  const current = store.get<MemberRecord>(dataKey(account.memberId));
  const handoff = handoffFor(account);
  const isNewer = handoff && (!current?.journeySavedAt || handoff.savedAt > current.journeySavedAt);
  if (current && !isNewer) return { record: current, updated: false };
  const record = buildMemberRecord(account, handoff);
  store.set(dataKey(account.memberId), record);
  return { record, updated: Boolean(handoff) };
}

export function signIn(account: MemberAccount, method: MemberSignInMethod) {
  const now = new Date().toISOString();
  saveAccounts(accounts().map((item) => (item.memberId === account.memberId ? { ...item, lastSignInAt: now } : item)));
  store.set(SESSION_KEY, { memberId: account.memberId, method, signedInAt: now, expiresAt: Date.now() + SESSION_HOURS * 3600_000 });
  const result = syncFromJourney(account);
  notify();
  return result;
}

export function currentSession(): { account: MemberAccount; record: MemberRecord; method: MemberSignInMethod; signedInAt: string } | null {
  const session = store.get<{ memberId: string; method: MemberSignInMethod; signedInAt: string; expiresAt: number }>(SESSION_KEY);
  if (!session || session.expiresAt < Date.now()) return null;
  const account = accounts().find((item) => item.memberId === session.memberId);
  if (!account) return null;
  const { record } = syncFromJourney(account);
  return { account, record, method: session.method, signedInAt: session.signedInAt };
}

export function signOut() {
  store.remove(SESSION_KEY);
  notify();
}

const JOURNEY_SIGNUP_KEY = "lumio.member.signup.v1";

/**
 * The journey's "Create account" step verifies the customer's email and mobile with one-time codes. When that has
 * just happened in this browser, the dashboard opens their account without asking for another code.
 * DEMO ONLY: in production the journey hands over a short-lived session token from the Lumio API instead.
 */
export function takeJourneySignup(): MemberAccount | null {
  const signup = store.get<{ firstName: string; lastName: string; email: string; mobile: string; verifiedAt: string; usedAt?: string }>(JOURNEY_SIGNUP_KEY);
  if (!signup || signup.usedAt || !signup.email) return null;
  if (Date.now() - new Date(signup.verifiedAt).getTime() > 24 * 3600_000) return null;
  store.set(JOURNEY_SIGNUP_KEY, { ...signup, usedAt: new Date().toISOString() });
  return createAccount(signup);
}
