/**
 * Live AutoPass client. Calls stay on the Lumio origin (/api/vehicle-marketplace/*); the server-side
 * BFF (Autopass_Backend/integrations/customer-bff.mjs) verifies the Lumio session, signs the bridge
 * call and forwards to the gateway. No AutoPass credentials or session tokens reach the browser.
 */
import type { AutopassApi } from "./types";

const BASE = "/api/vehicle-marketplace";

export class AutopassError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(BASE + path, { credentials: "same-origin", cache: "no-store", ...init });
  if (!r.ok) {
    let detail = `AutoPass request failed (${r.status})`;
    try {
      const body = await r.json();
      detail = body.detail || body.error || detail;
    } catch {
      /* non-JSON error */
    }
    throw new AutopassError(r.status, typeof detail === "string" ? detail : "Request rejected");
  }
  return r.json() as Promise<T>;
}

const post = <T,>(path: string, body?: unknown) =>
  call<T>(path, body === undefined ? { method: "POST" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const liveApi: AutopassApi = {
  mode: "live",
  marketplace: () => call("/marketplace"),
  organisations: () => call("/organisations"),
  deals: () => call("/deals"),
  deal: (id) => call(`/deals/${id}`),
  request: (body) => post("/requests", { trade_in: "", vehicle_id: null, order_type: "enquiry", spec: null, ...body }),
  accept: (d, o) => post(`/deals/${d}/offers/${o}/accept`),
  decline: (d, o, reason) => post(`/deals/${d}/offers/${o}/decline`, { reason }),
  message: (d, body) => post(`/deals/${d}/messages`, { body, attachment: null, meeting: null }),
  uploadDocument: (d, file) => {
    const data = new FormData();
    data.set("file", file);
    return call(`/documents?deal=${encodeURIComponent(d)}&category=document`, { method: "POST", body: data });
  },
  testDrive: (d, note) => post(`/deals/${d}/status`, { status: "Test drive requested", note }),
  cancel: (d, note) => post(`/deals/${d}/status`, { status: "Cancelled", note }),
  purchase: (d, note = "") => post(`/deals/${d}/purchase`, { confirm: true, note }),
  linkBroker: (d, org) => post(`/deals/${d}/link-broker/${encodeURIComponent(org)}`),
  brokerAuthority: () => call("/broker-authority"),
  grantBroker: (org, body) => post(`/broker-authority/${encodeURIComponent(org)}`, { max_price_cents: null, aion_consent: false, ...body }),
  financeScenario: (d, scenario) => post(`/deals/${d}/finance-scenario`, scenario),
  insight: (v) => call(`/anika/vehicle/${v}`),
  startDeposit: (d, amount_cents, method) => post(`/deals/${d}/deposits`, { amount_cents, method }),
  sandboxConfirm: (d, p, outcome) => post(`/deals/${d}/deposits/${p}/sandbox-confirm`, { outcome }),
};
