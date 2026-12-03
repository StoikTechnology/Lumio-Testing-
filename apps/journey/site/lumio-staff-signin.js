/*
 * Staff sign in for the live staff site: the Cognito hosted page (authorization code with PKCE, MFA enforced by
 * the pool). Loaded by lumio-config.js on the staff site only, before the app.
 *
 * The ID token is kept in this tab's sessionStorage (ul.lumio.staff.v1), which is what the console sends to
 * /v1/staff/*. The API checks it against the pool (issuer, audience, signature, expiry, group). Nothing is kept
 * after the tab closes; there is no refresh token in the browser, so staff sign in again when it expires (1 hour).
 */
(function () {
  "use strict";
  var cfg = globalThis.__LUMIO_CONFIG__ || {};
  var staff = cfg.staff;
  if (cfg.runtime !== "api" || !staff || !staff.cognitoDomain || !staff.clientId) return;

  var TOKEN = "ul.lumio.staff.v1";
  var PENDING = "ul.lumio.staff.pkce.v1";
  var domain = String(staff.cognitoDomain).replace(/\/$/, "");
  var redirect = window.location.origin + "/";

  function b64url(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function random(n) {
    var a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return b64url(a);
  }
  function claims(jwt) {
    try {
      var part = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch (e) {
      return null;
    }
  }
  function valid(jwt) {
    var c = jwt && claims(jwt);
    return Boolean(c && c.exp * 1000 > Date.now() + 60000 && c.aud === staff.clientId);
  }
  // Only a path on this site: "//host" or "/\\host" would leave it.
  function safeBack(back) {
    return typeof back === "string" && /^\/(?![\/\\])/.test(back) ? back : "/";
  }
  function get(k) {
    try { return sessionStorage.getItem(k); } catch (e) { return null; }
  }
  function set(k, v) {
    try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) { /* blocked */ }
  }

  async function signIn() {
    var verifier = random(48);
    var state = random(24);
    var digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    set(PENDING, JSON.stringify({ verifier: verifier, state: state, back: window.location.pathname + window.location.search }));
    var q = new URLSearchParams({
      response_type: "code",
      client_id: staff.clientId,
      redirect_uri: redirect,
      scope: "openid email profile",
      state: state,
      code_challenge: b64url(digest),
      code_challenge_method: "S256",
    });
    window.location.assign(domain + "/oauth2/authorize?" + q.toString());
  }

  function signOut() {
    set(TOKEN, null);
    var q = new URLSearchParams({ client_id: staff.clientId, logout_uri: redirect });
    window.location.assign(domain + "/logout?" + q.toString());
  }

  async function finish(code, state) {
    var pending = null;
    try { pending = JSON.parse(get(PENDING) || "null"); } catch (e) { pending = null; }
    set(PENDING, null);
    if (!pending || pending.state !== state) throw new Error("state");
    var res = await fetch(domain + "/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: staff.clientId,
        code: code,
        redirect_uri: redirect,
        code_verifier: pending.verifier,
      }).toString(),
      credentials: "omit",
    });
    if (!res.ok) throw new Error("token");
    var out = await res.json();
    if (!valid(out.id_token)) throw new Error("id_token");
    set(TOKEN, out.id_token);
    return safeBack(pending.back);
  }

  globalThis.lumioStaffSignIn = function () { void signIn(); };
  globalThis.lumioStaffSignOut = signOut;

  var params = new URLSearchParams(window.location.search);
  if (params.has("code") && params.has("state")) {
    // Back from the hosted page: swap the code before the app reads the token, then load the app again.
    document.documentElement.style.visibility = "hidden";
    finish(params.get("code"), params.get("state"))
      .then(function (back) { window.location.replace(back); })
      .catch(function () { set(TOKEN, null); window.location.replace("/"); });
    return;
  }
  if (params.has("error")) {
    window.history.replaceState(null, "", "/");
    return;
  }
  if (!valid(get(TOKEN))) {
    set(TOKEN, null);
    // Straight to sign in: nothing on the staff site works without it.
    document.documentElement.style.visibility = "hidden";
    void signIn();
  }
})();
