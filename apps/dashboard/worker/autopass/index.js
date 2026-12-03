/**
 * Lumio server route for the AutoPass marketplace: /api/vehicle-marketplace/*
 *
 * Deploy as a Cloudflare Worker route on the Lumio dashboard origin (compatibility flag
 * "nodejs_compat" is required for node:crypto). It verifies the member's Lumio session on the
 * server, then hands the request to AutoPass's own customer BFF, which signs the bridge call and
 * forwards it. The browser never sees AutoPass credentials or session tokens.
 *
 * Required secrets (wrangler secret put …):
 *   AUTOPASS_GATEWAY_URL   https://autopass-gateway.example (HTTPS, server-to-server)
 *   CUSTOMER_DASHBOARD_ORIGIN  https://dashboard.lumio.example (exact origin; CSRF check)
 *   BRIDGE_SECRET          shared with the gateway (BRIDGE_SECRET), rotate per environment
 *   LUMIO_IDENTITY_URL     Lumio Identity & Access service (blueprint section 6)
 *
 * The dashboard switches to this route with NEXT_PUBLIC_AUTOPASS_MODE=live at build time.
 */
import { createMarketplaceBff } from "./customer-bff.mjs";

let handler = null; // module scope: keeps the BFF's short-lived gateway sessions between requests

/**
 * Verify the member's session with Lumio Identity. Must return the stable subject and verified email,
 * or null. Never trust a subject/email sent by the browser. The current dashboard sign-in is a demo,
 * so this stays closed (returns null → 401) until the Identity service is live.
 */
async function identify(request, env) {
  if (!env.LUMIO_IDENTITY_URL) return null;
  const cookie = request.headers.get("cookie") || "";
  const r = await fetch(env.LUMIO_IDENTITY_URL + "/v1/session/verify", { method: "POST", headers: { cookie }, redirect: "error" });
  if (!r.ok) return null;
  const s = await r.json();
  return s && s.subject && s.email_verified ? { subject: String(s.subject), email: String(s.email) } : null;
}

export default {
  async fetch(request, env) {
    handler ??= createMarketplaceBff({
      gateway: env.AUTOPASS_GATEWAY_URL,
      origin: env.CUSTOMER_DASHBOARD_ORIGIN,
      secret: env.BRIDGE_SECRET,
      identify: (req) => identify(req, env),
    });
    return handler(request);
  },
};
