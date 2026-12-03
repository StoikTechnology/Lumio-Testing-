/**
 * Live mode: the dashboard talks to the Lumio API (services/api, /v1/members/*).
 *
 * The page's lumio-config.js (written at deploy time) sets window.__LUMIO_CONFIG__ = { runtime: "api", apiUrl, applyUrl }.
 * Without it the dashboard runs as the in-browser demo (memberStore.ts) and nothing here is used.
 *
 * Sign in: a six digit code to the account's email or mobile, then a session token. The journey hands a new
 * member's token over in the address fragment (#member=…), which never reaches a server; it's moved into this tab's
 * sessionStorage straight away and removed from the address. Member data is fetched for this tab only.
 */
import { HANDOFF_KEY, type JourneyHandoff } from "@/shared/member/memberData";
import type { MemberAccount } from "@/shared/member/memberStore";

interface LiveConfig {
  runtime?: string;
  apiUrl?: string;
  applyUrl?: string;
}

declare global {
  interface Window {
    __LUMIO_CONFIG__?: LiveConfig;
  }
}

const TOKEN_KEY = "lumio.member.token.v1";

export const liveConfig = (): LiveConfig | null => (typeof window === "undefined" ? null : window.__LUMIO_CONFIG__ ?? null);
export const isLive = () => liveConfig()?.runtime === "api";
const base = () => String(liveConfig()?.apiUrl ?? "").replace(/\/$/, "");

export class LiveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function token(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setToken(value: string | null) {
  try {
    if (value) window.sessionStorage.setItem(TOKEN_KEY, value);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked: the session lasts for this page only */
  }
}

async function call<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const t = token();
  if (auth && t) headers.Authorization = `Bearer ${t}`;
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), mode: "cors", credentials: "omit" });
  } catch {
    throw new LiveError("We can't connect right now. Check your internet connection and try again.", 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && auth) setToken(null);
    throw new LiveError(data?.error?.message ?? "Something went wrong. Try again in a minute.", res.status);
  }
  return data as T;
}

/** The journey just created this member's account: take the token from the address fragment. */
export function takeHandoverToken(): boolean {
  if (typeof window === "undefined") return false;
  const match = window.location.hash.match(/(?:^#|&)member=([A-Za-z0-9_-]{20,128})/);
  if (!match) return Boolean(token());
  setToken(match[1]);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return true;
}

/** An email as typed; a mobile as the sign in screen takes it (after +61, often without the leading 0). */
export function destination(value: string): string {
  const v = value.trim();
  if (v.includes("@")) return v;
  const digits = v.replace(/\D/g, "");
  if (digits.startsWith("61")) return `+${digits}`;
  return digits.startsWith("0") ? digits : `0${digits}`;
}

export const sendCode = (to: string) =>
  call<{ sent: boolean; to: string }>("POST", "/v1/members/sign-in/code", { destination: destination(to) }, false);

export async function verifyCode(to: string, code: string): Promise<void> {
  const out = await call<{ sessionToken: string }>("POST", "/v1/members/sign-in/verify", { destination: destination(to), code }, false);
  setToken(out.sessionToken);
}

interface Me {
  memberId: string;
  email: string;
  mobile: string;
  applications: { applicationId: string; status: string; submittedAt: string | null }[];
}

/**
 * The signed-in member and their latest application. The application's answers are priced again with
 * /v1/estimate (the customer view: no internal policy detail) and written where the dashboard reads them.
 */
export async function loadLiveMember(): Promise<MemberAccount | null> {
  if (!token()) return null;
  const me = await call<Me>("GET", "/v1/members/me");
  const latest = me.applications[0];
  let firstName = "", lastName = "";
  if (latest) {
    const { state } = await call<{ state: Record<string, unknown> }>("GET", `/v1/members/me/applications/${encodeURIComponent(latest.applicationId)}/journey`);
    firstName = String(state.firstName ?? "");
    lastName = String(state.lastName ?? "");
    let assessment: JourneyHandoff["assessment"] = null;
    try {
      assessment = await call<JourneyHandoff["assessment"]>("POST", "/v1/estimate", { state }, false);
    } catch {
      assessment = null; // the dashboard still shows the answers
    }
    const handoff: JourneyHandoff = {
      version: 1,
      savedAt: new Date().toISOString(),
      flow: state.loanUse === "business" ? "business" : "consumer",
      applicationId: latest.applicationId,
      submitted: latest.status !== "draft",
      answers: state,
      assessment,
    } as JourneyHandoff;
    try {
      window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
    } catch {
      /* storage blocked */
    }
  }
  return { memberId: me.memberId, firstName, lastName, email: me.email, mobile: me.mobile, createdAt: new Date().toISOString(), lastSignInAt: null };
}

export async function liveSignOut() {
  try {
    await call("POST", "/v1/members/sign-out");
  } catch {
    /* signed out locally anyway */
  }
  setToken(null);
  try {
    window.sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    /* nothing to remove */
  }
}

export const applyUrl = () => liveConfig()?.applyUrl ?? "/";
