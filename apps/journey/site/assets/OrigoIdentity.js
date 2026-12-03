// Verify your identity with OrigoID: AML/CTF identity checks (KYC) for applicants, and business checks (KYB) with
// every director and beneficial owner verified.
//
// The customer process follows the OrigoID customer preview (OrigoID, a Stoik Technology product, "with Anika AI"):
//   1 Welcome  2 Privacy consent  3 Choose ID  4 ID front  5 ID back (licence)  6 Check your details
//   7 Selfie holding the ID  8 Liveness check (3 prompts)  9 Ready to submit  →  checking  →  result
// Checks: Equifax document check with the issuing agency (Document Verification Service), Equifax identity sources
// (electoral roll, credit records), face match ID ⇄ selfie ⇄ liveness, Equifax PEP and sanctions screening.
// Business (KYB): ABN active and checksum, ACN checksum, entity type, GST, DFAT Consolidated List screening, then each
// director and beneficial owner (25% or more) verifies with their own OrigoID link.
//
// DEMO: this build simulates the camera and OrigoID's results in the browser (sessionStorage, one browser session).
// Nothing is photographed or sent. In production, Lumio's API creates an OrigoID verification per person, OrigoID sends
// each person their link by SMS or email, and OrigoID's webhook posts the result back (see README "OrigoID").

import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { m as reactDomModule } from "./Button-BQk14aoZ.js";

const { useState, useEffect, useRef, useCallback } = interop(reactModule(), 1);
const { jsx, jsxs, Fragment } = jsxRuntime();
const { createPortal } = reactDomModule();

const asset = name => new URL(`./origoid/${name}`, import.meta.url).href;
const LOGO = asset("origoid-logo.webp"), ICON = asset("origoid-icon.webp");
const LENDER = "Lumio Finance";
const LINK_HOURS = 72;

/* ── Outcomes OrigoID can return (the preview's five results) ───────────────────────────────────────────────── */
export const OUTCOMES = {
  pass: { label: "Pass", note: "Every check passes", status: "verified" },
  pep: { label: "Referred", note: "Equifax finds a possible PEP or sanctions match", status: "review" },
  liveness: { label: "Referred", note: "The liveness prompts aren’t followed", status: "review" },
  selfie: { label: "Fail", note: "A different person takes the selfie", status: "failed" },
  dvs: { label: "Fail", note: "The licence isn’t matched by the issuing agency", status: "failed" },
};
const STATUS = {
  not_started: ["todo", "Not started"],
  link_sent: ["pending", "Link sent"],
  in_progress: ["pending", "In progress"],
  verified: ["done", "Verified"],
  review: ["review", "Being reviewed"],
  failed: ["failed", "Couldn’t verify"],
  declined: ["failed", "Chose not to continue"],
};

/* ── Store (demo: this browser session) ─────────────────────────────────────────────────────────────────────── */
const key = applicationId => `lumio.origoid.${applicationId ?? "draft"}`;
const EVENT = "lumio:origoid";
function readStore(applicationId) {
  try { return JSON.parse(sessionStorage.getItem(key(applicationId))) ?? { people: {}, business: null }; }
  catch { return { people: {}, business: null }; }
}
function writeStore(applicationId, store) {
  try { sessionStorage.setItem(key(applicationId), JSON.stringify(store)); } catch { /* storage blocked: keeps working in memory */ }
  window.dispatchEvent(new Event(EVENT));
}
function useStore(applicationId) {
  const [store, setStore] = useState(() => readStore(applicationId));
  useEffect(() => {
    const refresh = () => setStore(readStore(applicationId));
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => window.removeEventListener(EVENT, refresh);
  }, [applicationId]);
  const update = useCallback(change => {
    const next = change(readStore(applicationId));
    writeStore(applicationId, next);
  }, [applicationId]);
  return [store, update];
}

/* ── Who has to verify ──────────────────────────────────────────────────────────────────────────────────────── */
const isBusiness = state => ["bizvehicle", "equipment", "bizunsecured"].includes(state.loanType) || state.loanUse === "business";
const fullName = state => [state.firstName, state.lastName].filter(Boolean).join(" ").trim();

export function partiesFor(state) {
  if (isBusiness(state) && Array.isArray(state.directors) && state.directors.length) {
    return state.directors.filter(d => d?.name).map((d, index) => ({
      id: d.id ?? `director-${index}`,
      name: d.isApplicant && fullName(state) ? fullName(state) : d.name,
      firstName: (d.isApplicant && state.firstName) || String(d.name).split(" ")[0],
      role: Number(d.shareholding) >= 25 ? "Director and beneficial owner" : "Director",
      shareholding: Number(d.shareholding) || null,
      email: d.email ?? null, mobile: d.mobile ?? null,
      isApplicant: !!d.isApplicant,
    })).sort((a, b) => Number(b.isApplicant) - Number(a.isApplicant));
  }
  const people = [{ id: "applicant", name: fullName(state) || "You", firstName: state.firstName || "there", role: "Applicant",
    email: state.email ?? null, mobile: state.mobile ?? null, isApplicant: true }];
  if (state.jointApplicant && state.joint?.name) {
    people.push({ id: "joint", name: state.joint.name, firstName: String(state.joint.name).split(" ")[0], role: "Joint applicant",
      email: state.joint.email ?? null, mobile: state.joint.mobile ?? null, isApplicant: false });
  }
  return people;
}

/* ── Business checks (KYB) ──────────────────────────────────────────────────────────────────────────────────── */
const digits = value => String(value ?? "").replace(/\D/g, "");
export function abnValid(value) {
  const d = digits(value).split("").map(Number);
  if (d.length !== 11) return false;
  d[0] -= 1;
  return d.reduce((sum, n, i) => sum + n * [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19][i], 0) % 89 === 0;
}
export function acnValid(value) {
  const d = digits(value).split("").map(Number);
  if (d.length !== 9) return false;
  const remainder = d.slice(0, 8).reduce((sum, n, i) => sum + n * (8 - i), 0) % 10;
  return (10 - remainder) % 10 === d[8];
}
const formatAbn = value => digits(value).replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
const formatAcn = value => digits(value).replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");

export function kybChecks(state, sanctionsHit = false) {
  const b = state.business ?? {};
  const company = b.structure === "company" || /company/i.test(b.entityType ?? "");
  const checks = [
    { id: "abn", label: "ABN", detail: b.abn ? `${formatAbn(b.abn)} · ${b.abnStatus ?? "status unknown"}${abnValid(b.abn) ? " · checksum correct" : ""}` : "No ABN entered",
      state: b.abn && abnValid(b.abn) && /active/i.test(b.abnStatus ?? "") ? "done" : b.abn ? "review" : "failed" },
    company && { id: "acn", label: "ACN", detail: b.acn ? `${formatAcn(b.acn)}${acnValid(b.acn) ? " · checksum correct" : " · check the 9 digits"}` : "No ACN entered",
      state: b.acn && acnValid(b.acn) ? "done" : "review" },
    { id: "entity", label: "Entity", detail: [b.entityName, b.entityType].filter(Boolean).join(" · ") || "Not entered", state: b.entityName ? "done" : "review" },
    { id: "gst", label: "GST", detail: b.gstRegistered ? `Registered${b.gstRegisteredFrom ? ` from ${new Date(b.gstRegisteredFrom).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}` : ""}` : "Not registered for GST", state: "done" },
    { id: "sanctions", label: "Sanctions", detail: sanctionsHit ? "Possible match on the DFAT Consolidated List. Compliance reviews it." : "No sanctions matches for the business (DFAT Consolidated List)", state: sanctionsHit ? "review" : "done" },
    { id: "people", label: "Directors and owners", detail: "Each director and beneficial owner (25% or more) verifies below", state: "info" },
  ].filter(Boolean);
  const outcome = checks.some(c => c.state === "failed") ? "failed" : checks.some(c => c.state === "review") ? "review" : "verified";
  return { checks, outcome, source: b.lookupSource ?? "Australian Business Register" };
}

/** Overall result for the Verification step: ready to submit when nobody is outstanding or failed. */
export function identitySummary(state, store) {
  const people = partiesFor(state);
  const statuses = people.map(p => store.people?.[p.id]?.status ?? "not_started");
  const business = isBusiness(state) ? store.business?.outcome ?? null : "verified";
  const done = statuses.every(s => s === "verified" || s === "review") && (business === "verified" || business === "review");
  return {
    people, statuses, business, done,
    blocked: statuses.some(s => s === "failed" || s === "declined") || business === "failed",
    outstanding: statuses.filter(s => !["verified", "review"].includes(s)).length + (business ? 0 : 1),
  };
}

/* ── Small pieces ───────────────────────────────────────────────────────────────────────────────────────────── */
function Pill({ status }) {
  const [tone, label] = STATUS[status] ?? STATUS.not_started;
  return jsx("span", { className: `oid-pill oid-pill-${tone}`, children: label });
}
function CheckRow({ label, detail, state }) {
  const mark = { done: "✓", review: "!", failed: "✕", info: "i", pending: "…" }[state] ?? "•";
  return jsxs("li", { className: `oid-check oid-check-${state}`, children: [
    jsx("span", { className: "oid-check-mark", "aria-hidden": "true", children: mark }),
    jsxs("span", { children: [jsx("strong", { children: label }), jsx("small", { children: detail })] }),
  ] });
}
const maskMobile = m => m ? `mobile ending ${digits(m).slice(-3)}` : "your mobile";

/* ── The card on the Verification step ──────────────────────────────────────────────────────────────────────── */
function OrigoDemoCard({ state, applicationId, ready, onReady, onSummary }) {
  const [store, update] = useStore(applicationId);
  const [open, setOpen] = useState(null);          // person being verified in the OrigoID flow
  const [simulate, setSimulate] = useState("pass"); // demo: OrigoID result to simulate
  const [sms, setSms] = useState(null);             // person whose SMS preview is shown
  const business = isBusiness(state);
  const summary = identitySummary(state, store);

  useEffect(() => { onReady?.(summary.done); }, [summary.done]);
  // The Verification checklist's "Identity (KYC/AML)" row: Pending until OrigoID returns a result.
  const rowKey = summary.statuses.join() + "|" + summary.business;
  useEffect(() => {
    const verified = summary.statuses.filter(s => s === "verified").length, total = summary.statuses.length;
    const row = summary.blocked ? { state: "failed", detail: "Someone couldn’t be verified. We’ll help them verify another way." }
      : summary.done && summary.statuses.every(s => s === "verified") && summary.business === "verified" ? { state: "done", detail: total > 1 ? `All ${total} people verified with OrigoID.` : "Verified with OrigoID." }
      : summary.done ? { state: "review", detail: "Submitted to OrigoID. Some results are being reviewed by our team." }
      : summary.statuses.some(s => s === "in_progress" || s === "link_sent") ? { state: "pending", detail: `Pending. ${verified} of ${total} ${total === 1 ? "person" : "people"} verified so far.` }
      : { state: "pending", detail: `Pending. Start identification with OrigoID below. It takes about 3 minutes${total > 1 ? " for each person" : ""}.` };
    onSummary?.(row);
  }, [rowKey]);

  // KYB runs as soon as the business details are in (demo: simulated register and DFAT responses).
  useEffect(() => {
    if (!business || store.business) return;
    const timer = setTimeout(() => update(s => ({ ...s, business: { ...kybChecks(state, simulate === "pep"), checkedAt: new Date().toISOString() } })), 900);
    return () => clearTimeout(timer);
  }, [business, !!store.business]);

  // Keep the older identity flag in step, so the journey dashboard shows "Review and submit" once identity is done.
  useEffect(() => {
    if (!applicationId) return;
    try {
      const previous = JSON.parse(sessionStorage.getItem(`lumio.identity.${applicationId}`) ?? "null");
      if (summary.done && previous?.status !== "verified") {
        sessionStorage.setItem(`lumio.identity.${applicationId}`, JSON.stringify({ status: "verified", provider: "OrigoID", expiresAt: Date.now() + 864e5, token: "origoid" }));
      }
    } catch { /* storage blocked */ }
  }, [summary.done, applicationId]);

  const sendLink = person => {
    update(s => ({ ...s, people: { ...s.people, [person.id]: { ...(s.people?.[person.id] ?? {}), status: "link_sent", sentAt: new Date().toISOString(), expiresAt: Date.now() + LINK_HOURS * 3600e3 } } }));
    setSms(person.id);
  };
  const finish = (person, result) => {
    update(s => ({ ...s, people: { ...s.people, [person.id]: { ...(s.people?.[person.id] ?? {}), ...result, completedAt: new Date().toISOString() } } }));
    setOpen(null);
  };

  const headline = summary.done ? "Identity checks complete"
    : summary.blocked ? "We need to verify someone another way"
    : "Identity (KYC/AML): pending";

  return jsxs("section", { className: "vstat-card oid-card", "aria-labelledby": "oid-title", children: [
    jsxs("header", { className: "oid-card-head", children: [
      jsx("img", { src: ICON, alt: "", className: "oid-card-icon", width: 44, height: 44 }),
      jsxs("div", { children: [
        jsx("h2", { id: "oid-title", children: "Verify your identity" }),
        jsx("p", { className: "oid-card-sub", children: business
          ? "Lenders must confirm who owns and controls the business before approving the loan. Each director and beneficial owner verifies with OrigoID, and we check the business."
          : "Lenders must confirm who you are before approving a loan. It’s part of our anti money laundering and counter terrorism financing checks." }),
      ] }),
      jsx("img", { src: LOGO, alt: "OrigoID, identity verified", className: "oid-card-logo", width: 120, height: 40 }),
    ] }),
    jsxs("div", { className: `oid-summary oid-summary-${summary.done ? "done" : summary.blocked ? "failed" : "todo"}`, role: "status", children: [
      jsx("strong", { children: headline }),
      jsx("span", { children: summary.done
        ? "Thanks. Anything being reviewed is checked by our team before approval."
        : "You can still submit your application now. Complete identification as soon as you can: the lender can’t approve the loan until it’s done. It takes about 3 minutes: a quick consent, your ID details, two photos of your ID, a selfie holding it and a short liveness check." }),
    ] }),

    business && jsxs("div", { className: "oid-block", children: [
      jsxs("h3", { children: ["Business checks ", jsx("small", { children: "KYB" })] }),
      store.business
        ? jsxs(Fragment, { children: [
            jsx("ul", { className: "oid-checks", children: store.business.checks.map(c => jsx(CheckRow, { ...c }, c.id)) }),
            jsx("p", { className: "oid-fine", children: `Checked with ${store.business.source} and the DFAT Consolidated List · ${new Date(store.business.checkedAt).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}` }),
          ] })
        : jsx("p", { className: "oid-fine", role: "status", children: "Checking the business with the Australian Business Register and the DFAT Consolidated List…" }),
    ] }),

    jsxs("div", { className: "oid-block", children: [
      jsx("h3", { children: business ? "People to verify" : summary.people.length > 1 ? "People to verify" : "Your verification" }),
      jsx("ul", { className: "oid-people", children: summary.people.map((person, index) => {
        const record = store.people?.[person.id] ?? {};
        const status = record.status ?? "not_started";
        const finished = ["verified", "review"].includes(status);
        return jsxs("li", { className: "oid-person", children: [
          jsx("span", { className: "oid-avatar", "aria-hidden": "true", children: person.name.split(" ").map(w => w[0]).slice(0, 2).join("") }),
          jsxs("div", { className: "oid-person-text", children: [
            jsxs("strong", { children: [person.name, person.isApplicant && business ? " (you)" : ""] }),
            jsx("small", { children: [person.role, person.shareholding ? `${person.shareholding}% shareholding` : null].filter(Boolean).join(" · ") }),
            record.result?.message && jsx("small", { className: `oid-result-note oid-result-${status}`, children: record.result.message }),
            status === "link_sent" && jsx("small", { children: `Link sent to ${maskMobile(person.mobile)}${person.email ? " and email" : ""} · valid for ${LINK_HOURS} hours` }),
          ] }),
          jsx(Pill, { status }),
          jsxs("div", { className: "oid-person-actions", children: [
            !finished && person.isApplicant && jsx("button", { type: "button", className: "oid-btn oid-btn-primary",
              onClick: () => setOpen(person), children: status === "failed" || status === "declined" ? "Try again" : status === "not_started" || status === "link_sent" ? "Start identification" : "Continue identification" }),
            !finished && person.isApplicant && jsx("button", { type: "button", className: "oid-btn oid-btn-ghost", disabled: !ready, onClick: () => sendLink(person),
              children: "Send the link to my phone" }),
            !finished && !person.isApplicant && jsx("button", { type: "button", className: "oid-btn oid-btn-primary", onClick: () => sendLink(person),
              children: status === "link_sent" ? "Send again" : `Send ${person.firstName} their link` }),
            !finished && status === "link_sent" && jsx("button", { type: "button", className: "oid-btn oid-btn-ghost", onClick: () => setOpen(person),
              children: person.isApplicant ? "Open the link (demo)" : "Open their link (demo)" }),
          ] }),
          sms === person.id && status === "link_sent" && jsxs("div", { className: "oid-sms", role: "note", children: [
            jsx("strong", { children: `Demo SMS to ${maskMobile(person.mobile)}` }),
            jsx("p", { children: `${LENDER}: Hi ${person.firstName}, please verify your identity for ${business ? `${state.business?.entityName ? titleCase(state.business.entityName) : "the business"}’s` : "your"} loan application with OrigoID. It takes about 3 minutes: origoid.app/v/••••••. The link works for ${LINK_HOURS} hours.` }),
            jsx("p", { className: "oid-fine", children: "Demo only. No SMS or email is sent." }),
          ] }),
        ] }, person.id);
      }) }),
      !ready && jsx("p", { className: "oid-fine", children: "To get the link on your phone instead, verify your mobile first." }),
    ] }),

    jsxs("details", { className: "oid-demo", children: [
      jsx("summary", { children: "Demo settings · OrigoID result to simulate" }),
      jsx("div", { className: "oid-demo-options", role: "radiogroup", "aria-label": "Result to simulate", children: Object.entries(OUTCOMES).map(([id, o]) =>
        jsxs("label", { className: "oid-demo-option", children: [
          jsx("input", { type: "radio", name: "oid-simulate", value: id, checked: simulate === id, onChange: () => setSimulate(id) }),
          jsx("b", { className: `oid-tone-${o.status}`, children: o.label }), jsx("span", { children: o.note }),
        ] }, id)) }),
      jsx("button", { type: "button", className: "oid-btn oid-btn-ghost", onClick: () => { try { sessionStorage.removeItem(key(applicationId)); sessionStorage.removeItem(`lumio.identity.${applicationId}`); } catch {} window.dispatchEvent(new Event(EVENT)); },
        children: "Reset identity checks" }),
      jsx("p", { className: "oid-fine", children: "The camera and OrigoID’s results are simulated in this preview. Nothing is photographed or sent." }),
    ] }),

    open && jsx(OrigoFlow, { state, person: open, applicationId, business, simulate, onClose: () => setOpen(null), onDone: result => finish(open, result),
      onStarted: () => update(s => ({ ...s, people: { ...s.people, [open.id]: { ...(s.people?.[open.id] ?? {}), status: "in_progress" } } })) }),
  ] });
}

/* ── The OrigoID customer flow (what the person sees after tapping their link) ──────────────────────────────── */
const ANSWERS = {
  "Why do you need this?": `Your lender must confirm who you are before approving a loan. Matching your face to your ID stops someone else applying in your name.`,
  "Is my data safe?": "Your photos are encrypted and stored in Australia. They’re used only to verify you and are deleted 30 days after a decision.",
  "What does Equifax check?": "Equifax checks the details you type against official records, like the issuing agency for your licence or passport. It’s an identity check, not a credit application.",
  "Which ID can I use?": "A current Australian driver licence or passport, or another government photo ID showing your date of birth.",
};
const LOAN_LABEL = { personal: "personal loan", car: "car loan", caravan: "caravan loan", motorhome: "motorhome loan", motorbike: "motorbike loan",
  bizvehicle: "business vehicle loan", equipment: "equipment finance", bizunsecured: "business loan" };
const STATES = ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "ACT", "NT"];
const COUNTRIES = ["Australia", "New Zealand", "United Kingdom", "India", "China", "Philippines", "Vietnam", "South Africa", "United States", "Another country"];

function seedNumber(text, length) {
  let h = 7; for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) % 1000000007;
  let out = ""; while (out.length < length) { h = (h * 48271) % 2147483647; out += String(h % 10); }
  return out;
}
const dobText = value => { const d = value ? new Date(value) : null; return d && !isNaN(d) ? d.toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : ""; };

function AnikaBubble({ text, questions = true }) {
  const [answer, setAnswer] = useState(null);
  const [asked, setAsked] = useState("");
  return jsxs("div", { className: "oid-anika", children: [
    jsx("span", { className: "oid-anika-avatar", "aria-hidden": "true", children: "A" }),
    jsxs("div", { className: "oid-anika-body", children: [
      jsx("small", { children: "Anika · your AI guide" }),
      jsx("p", { children: text }),
      questions && jsx("div", { className: "oid-chips", children: Object.keys(ANSWERS).map(q => jsx("button", { type: "button", className: "oid-chip", onClick: () => setAnswer(q), "aria-pressed": answer === q, children: q }, q)) }),
      answer && jsx("p", { className: "oid-answer", role: "status", children: ANSWERS[answer] }),
      questions && jsxs("form", { className: "oid-ask", onSubmit: e => { e.preventDefault(); if (!asked.trim()) return;
          const match = Object.keys(ANSWERS).find(q => q.toLowerCase().split(" ").some(w => w.length > 4 && asked.toLowerCase().includes(w.replace(/\W/g, ""))));
          setAnswer(null); setTimeout(() => setAnswer(match ?? "__other"), 10); }, children: [
        jsx("input", { "aria-label": "Ask Anika a question", placeholder: "Ask Anika a question", value: asked, onChange: e => setAsked(e.target.value) }),
        jsx("button", { type: "submit", children: "Ask" }),
      ] }),
      answer === "__other" && jsx("p", { className: "oid-answer", role: "status", children: "I can help with this verification: what we check, why, and how your data is kept safe. For anything about your loan, Lumio Finance is the best to ask." }),
    ] }),
  ] });
}

function Camera({ mode, onCaptured, label }) {
  // Simulated camera, like the OrigoID preview: an illustrated card or face, guidance, then capture.
  const [phase, setPhase] = useState("framing");
  useEffect(() => { const t = setTimeout(() => setPhase("ready"), 1100); return () => clearTimeout(t); }, [mode]);
  const capture = () => { setPhase("reading"); setTimeout(() => setPhase("captured"), 1300); };
  const card = mode !== "selfie";
  const tip = card
    ? phase === "framing" ? "Fit the whole ID inside the frame, photo side up" : "ID in frame. Hold still and tap the button"
    : phase === "framing" ? "Hold your ID next to your chin, photo facing me" : "Perfect. Hold still and tap the button";
  return jsxs("div", { className: "oid-camera-wrap", children: [
    jsxs("div", { className: `oid-camera oid-camera-${card ? "card" : "selfie"} oid-phase-${phase}`, role: "img", "aria-label": label, children: [
      card ? jsxs("div", { className: `oid-sample-card${mode === "back" ? " is-back" : ""}`, children: [
        jsx("span", { className: "oid-sample-title", children: mode === "back" ? "SAMPLE ID CARD · BACK" : mode === "passport" ? "PASSPORT · SAMPLE" : "SAMPLE ID CARD" }),
        mode !== "back" && jsx("span", { className: "oid-sample-photo" }),
        jsx("span", { className: "oid-sample-lines" }),
        jsx("span", { className: "oid-sample-foot", children: "NOT A REAL DOCUMENT" }),
      ] }) : jsxs("div", { className: "oid-selfie", children: [jsx("span", { className: "oid-oval" }), jsx("span", { className: "oid-face" }), jsx("span", { className: "oid-held-card" })] }),
      jsx("span", { className: "oid-frame", "aria-hidden": "true" }),
      phase === "reading" && jsx("span", { className: "oid-reading", children: card ? "Anika is reading your ID…" : "Anika is checking your photo…" }),
    ] }),
    jsx("p", { className: "oid-tip", role: "status", children: phase === "captured" ? (card ? "Got it. The photo is clear." : "Perfect, I can see you and your ID clearly.") : tip }),
    phase === "captured" && !card && jsx("ul", { className: "oid-mini-checks", children: ["Good lighting", "Your face visible", "Holding your ID", "ID photo visible"].map(t => jsxs("li", { children: ["✓ ", t] }, t)) }),
    phase === "captured"
      ? jsxs("div", { className: "oid-row", children: [
          jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: onCaptured, children: "Use this photo" }),
          jsx("button", { type: "button", className: "oid-btn oid-btn-link", onClick: () => setPhase("framing"), children: "Take it again" }),
        ] })
      : jsx("button", { type: "button", className: "oid-shutter", disabled: phase !== "ready", onClick: capture, "aria-label": card ? "Take the photo of your ID" : "Take your selfie" }),
  ] });
}

function Liveness({ outcome, onDone }) {
  const prompts = ["Slowly turn your head to your left", "Slowly turn your head to your right", "Now bring the phone closer to your face"];
  const [index, setIndex] = useState(-1);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (index < 0 || failed) return;
    if (outcome === "liveness" && index === 1) { const t = setTimeout(() => setFailed(true), 2200); return () => clearTimeout(t); }
    if (index >= prompts.length) { const t = setTimeout(() => onDone({ liveness: "passed" }), 600); return () => clearTimeout(t); }
    const t = setTimeout(() => setIndex(i => i + 1), 1500); return () => clearTimeout(t);
  }, [index, failed]);
  if (failed) return jsxs("div", { className: "oid-stack", children: [
    jsx("p", { className: "oid-warn", role: "alert", children: "Your liveness check wasn’t completed, so a person will review your verification." }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: () => onDone({ liveness: "not_completed" }), children: "Continue anyway" }),
  ] });
  return jsxs("div", { className: "oid-stack", children: [
    jsxs("div", { className: `oid-live oid-live-${index}`, "aria-hidden": "true", children: [jsx("span", { className: "oid-live-ring", style: { "--p": `${Math.max(0, Math.min(index, 3)) / 3 * 100}%` } }), jsx("span", { className: "oid-face oid-face-live" })] }),
    jsx("p", { className: "oid-tip", role: "status", "aria-live": "polite", children: index < 0 ? "Look straight at the camera with your face in the oval" : index < prompts.length ? prompts[index] : "Done, thank you" }),
    jsx("ol", { className: "oid-prompts", children: prompts.map((p, i) => jsx("li", { className: i < index ? "is-done" : i === index ? "is-now" : "", children: p }, p)) }),
    index < 0 && jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: () => setIndex(0), children: "Start the liveness check" }),
    jsx("p", { className: "oid-fine", children: "Move your head slowly, not the phone." }),
  ] });
}

function resultFor(outcome, document, person) {
  const docName = document.type === "passport" ? `${document.country === "Australia" ? "Australian" : document.country} passport` : `${document.state} driver licence`;
  const checks = {
    dvs: ["Document check", `Document verified with the issuing agency (${docName})`, "done"],
    sources: ["Identity sources", "Name, date of birth and address matched (Equifax, electoral roll)", "done"],
    face: ["Face match", "ID photo matches your selfie", "done"],
    live: ["Liveness", "Passed: 3 of 3 prompts", "done"],
    screen: ["PEP and sanctions", "No PEP or sanctions match", "done"],
  };
  let status = "verified", title = "You’re verified", message = "Identity verified with OrigoID.";
  let text = `Thanks, ${person.firstName}. Your identity is confirmed. You can go back to ${LENDER}.`;
  if (outcome === "pep") { checks.screen = ["PEP and sanctions", "Possible match found in screening. Our compliance team reviews it.", "review"];
    status = "review"; title = "We’re reviewing your details"; message = "Referred: possible PEP or sanctions match. Compliance reviews it before approval.";
    text = "Some results need a person to look at them. We’ll be in touch if we need anything else. You don’t need to do anything now."; }
  if (outcome === "liveness") { checks.live = ["Liveness", "Not completed. A person will review it.", "review"];
    status = "review"; title = "We’re reviewing your details"; message = "Referred: liveness check not completed. A person reviews it.";
    text = "Your liveness check wasn’t completed, so a person will review your verification. You don’t need to do anything now."; }
  if (outcome === "selfie") { checks.face = ["Face match", "The selfie doesn’t match the photo on your ID", "failed"];
    status = "failed"; title = "We couldn’t verify you"; message = "Not verified: the selfie didn’t match the ID photo.";
    text = `${LENDER} will contact you to help you verify another way.`; }
  if (outcome === "dvs") { checks.dvs = ["Document check", "Document details not matched at the issuing agency", "failed"];
    status = "failed"; title = "We couldn’t verify you"; message = "Not verified: the document details didn’t match the issuing agency’s record.";
    text = `Check the details on your ID and try again, or ${LENDER} will help you verify another way.`; }
  return { status, title, text, message, checks: Object.values(checks).map(([label, detail, state]) => ({ label, detail, state })) };
}

export function OrigoFlow({ state, person, applicationId, business, simulate, onClose, onDone, onStarted }) {
  const [document, setDocument] = useState({ type: "licence", country: "Australia", state: (state.business?.state || (state.addresses?.[0]?.address ?? "").match(/\b(QLD|NSW|VIC|SA|WA|TAS|ACT|NT)\b/)?.[1] || "QLD") });
  const steps = ["welcome", "privacy", "choose", "front", ...(document.type === "licence" ? ["back"] : []), "details", "selfie", "liveness", "ready"];
  const [stepId, setStepId] = useState("welcome");
  const [consents, setConsents] = useState([false, false, false]);
  const [checking, setChecking] = useState(-1);
  const [result, setResult] = useState(null);
  const [declined, setDeclined] = useState(false);
  const [edited, setEdited] = useState({});
  const [liveness, setLiveness] = useState(null);
  const heading = useRef(null);
  const index = steps.indexOf(stepId);
  const go = id => setStepId(id);
  const next = () => go(steps[Math.min(steps.length - 1, index + 1)]);
  const back = () => index > 0 && go(steps[index - 1]);
  useEffect(() => { heading.current?.focus(); }, [stepId, checking >= 0, !!result, declined]);
  useEffect(() => {
    const onKey = e => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = window.document.body.style.overflow;
    window.document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); window.document.body.style.overflow = overflow; };
  }, []);

  const applicant = person.isApplicant;
  const address = applicant ? state.addresses?.[0]?.address ?? "" : "";
  const [fields, setFields] = useState(() => {
    const [first, ...rest] = person.name.split(" ");
    return {
      firstName: applicant ? state.firstName ?? first : first, middleNames: applicant ? state.middleName ?? "" : "",
      lastName: applicant ? state.lastName ?? rest.join(" ") : rest.join(" "),
      dob: applicant ? dobText(state.dob) : "", address,
      licenceNumber: seedNumber(person.name + "licence", 9), cardNumber: "P" + seedNumber(person.name + "card", 7),
      passportNumber: "PA" + seedNumber(person.name + "passport", 7),
    };
  });
  const setField = (name, value) => { setFields(f => ({ ...f, [name]: value })); setEdited(e => ({ ...e, [name]: true })); };

  const submit = () => {
    setChecking(0);
    let i = 0;
    const tick = () => { i += 1; if (i <= 5) { setChecking(i); setTimeout(tick, 650); } else {
      const r = resultFor(simulate === "liveness" || liveness === "not_completed" ? "liveness" : simulate, document, person);
      setResult(r); setChecking(-1);
    } };
    setTimeout(tick, 650);
  };

  const loan = LOAN_LABEL[state.loanType] ?? "loan";
  const title = { welcome: "Welcome", privacy: "Privacy", choose: "Your ID", front: document.type === "licence" ? "Licence front" : "Passport photo page", back: "Back of licence",
    details: "Check your details", selfie: "Selfie with ID", liveness: "Liveness check", ready: "Ready to submit" }[stepId];

  let body;
  if (declined) body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "No problem" }),
    jsx("p", { children: `We haven’t taken any photos. ${LENDER} has been told and will help you verify another way.` }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: () => onDone({ status: "declined", result: { message: "Chose not to continue. We’ll help them verify another way." } }), children: `Back to ${LENDER}` }),
  ] });
  else if (result) body = jsxs("div", { className: "oid-stack", children: [
    jsx("div", { className: `oid-result-badge oid-result-${result.status}`, "aria-hidden": "true", children: result.status === "verified" ? "✓" : result.status === "review" ? "…" : "✕" }),
    jsx("h2", { ref: heading, tabIndex: -1, children: result.title }),
    jsx("p", { children: result.text }),
    jsx("ul", { className: "oid-checks", children: result.checks.map(c => jsx(CheckRow, { ...c }, c.label)) }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: () => onDone({ status: result.status, result: { message: result.message, checks: result.checks }, document: { type: document.type, state: document.state, country: document.country } }),
      children: `Back to ${LENDER}` }),
  ] });
  else if (checking >= 0) {
    const lines = ["Reading your ID", "Matching your face to your ID", "Checking the liveness frames", "Equifax: checking your document with the issuing agency", "Equifax: identity sources, PEP and sanctions screening"];
    body = jsxs("div", { className: "oid-stack", children: [
      jsx("h2", { ref: heading, tabIndex: -1, children: "Checking your details" }),
      jsx("p", { children: "Thanks! I’m checking everything now. This usually takes under a minute." }),
      jsx("ul", { className: "oid-checks", children: lines.map((l, i) => jsx(CheckRow, { label: l, detail: i < checking ? "Done" : i === checking ? "Checking…" : "Waiting", state: i < checking ? "done" : "pending" }, l)) }),
    ] });
  }
  else if (stepId === "welcome") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: `Hi ${person.firstName}, let’s confirm it’s you` }),
    jsx("p", { children: `${LENDER} has asked you to verify your identity for ${business ? `${state.business?.entityName ? titleCase(state.business.entityName) + "’s" : "the business"} ${loan}, as ${/owner/.test(person.role) ? "a director and beneficial owner" : "a director"}` : `your ${loan} application`}${applicationId ? ` ${applicationId}` : ""}.` }),
    jsx(AnikaBubble, { text: `Hi ${person.firstName}, I’m Anika, your verification guide. This takes about 3 minutes.` }),
    jsxs("div", { className: "oid-need", children: [jsx("strong", { children: "You’ll need" }), jsxs("ol", { children: [
      jsx("li", { children: "Your Australian driver licence or passport" }), jsx("li", { children: "Your phone’s camera and a well lit spot" }), jsx("li", { children: "About 3 minutes" })] })] }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: () => { onStarted?.(); next(); }, children: "Start" }),
  ] });
  else if (stepId === "privacy") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "Your privacy" }),
    jsx(AnikaBubble, { text: "Before I take any photos, please read how your information is used. Ask me anything below." }),
    jsxs("div", { className: "oid-notice", tabIndex: 0, "aria-label": "Privacy collection notice", children: [
      jsx("h3", { children: "Who collects your information" }),
      jsx("p", { children: `OrigoID, a Stoik Technology product, collects it on behalf of ${LENDER}, who may use it to meet identity checking obligations, including under anti money laundering law.` }),
      jsx("h3", { children: "What we collect" }),
      jsx("p", { children: "Photos of your ID, a selfie of you holding your ID, short video frames from a liveness check, a mathematical template of your face made from those photos, the details you type, your IP address, approximate location and device details." }),
      jsx("h3", { children: "Who checks it" }),
      jsx("p", { children: "Equifax checks your details against official records, including the issuing agency for your document through the Document Verification Service, the electoral roll and credit records, and screens for politically exposed persons (PEP) and sanctions. It’s an identity check, not a credit application." }),
      jsx("h3", { children: "How long we keep it" }),
      jsx("p", { children: "Photos, liveness frames and face templates are deleted 30 days after a decision. The verification result is kept for 7 years where the law requires it." }),
      jsx("p", { children: "You don’t have to agree. If you don’t, we’ll help you verify another way. You can ask to access or correct your information, and complain to us or to the OAIC (oaic.gov.au)." }),
    ] }),
    jsxs("fieldset", { className: "oid-consents", children: [jsx("legend", { className: "oid-sr", children: "Your consent" }),
      ["I’ve read the privacy notice.", "I agree to OrigoID collecting and using my photos and face template to verify my identity.",
       "I agree to my details being checked with Equifax, the issuing agency for my document (through the Document Verification Service), and the other sources above."]
        .map((text, i) => jsxs("label", { className: "oid-consent", children: [
          jsx("input", { type: "checkbox", checked: consents[i], onChange: e => setConsents(c => c.map((v, j) => j === i ? e.target.checked : v)) }), jsx("span", { children: text }) ] }, i)) ]}),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", disabled: !consents.every(Boolean), onClick: next, children: "I agree" }),
    !consents.every(Boolean) && jsx("p", { className: "oid-fine", children: "Tick all three to continue." }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-link", onClick: () => setDeclined(true), children: "I don’t agree" }),
  ] });
  else if (stepId === "choose") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "Which ID will you use?" }),
    jsx(AnikaBubble, { text: "Choose your ID, then photograph it. I’ll read your details from the photo, so you won’t need to type them.", questions: false }),
    jsx("div", { className: "oid-choices", role: "radiogroup", "aria-label": "Your ID", children: [
      ["licence", "Australian driver licence", "Any state or territory. You’ll photograph the front and the back."],
      ["passport", "Passport", "Australian or from another country. You’ll photograph the photo page."],
    ].map(([value, name, sub]) => jsxs("label", { className: `oid-choice${document.type === value ? " is-on" : ""}`, children: [
      jsx("input", { type: "radio", name: "oid-doc", checked: document.type === value, onChange: () => setDocument(d => ({ ...d, type: value })) }),
      jsxs("span", { children: [jsx("strong", { children: name }), jsx("small", { children: sub })] }),
    ] }, value)) }),
    document.type === "licence" && jsxs("label", { className: "oid-field", children: [jsx("span", { children: "Issuing state or territory" }),
      jsx("select", { value: document.state, onChange: e => setDocument(d => ({ ...d, state: e.target.value })), children: STATES.map(s => jsx("option", { children: s }, s)) })] }),
    document.type === "passport" && jsxs(Fragment, { children: [
      jsxs("label", { className: "oid-field", children: [jsx("span", { children: "Country that issued your passport" }),
        jsx("select", { value: document.country, onChange: e => setDocument(d => ({ ...d, country: e.target.value })), children: COUNTRIES.map(c => jsx("option", { children: c }, c)) })] }),
      document.country !== "Australia" && jsx("p", { className: "oid-fine", children: "For a passport from another country, Equifax checks it with your current Australian visa through the Department of Home Affairs." }),
    ] }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: next, children: "Continue" }),
  ] });
  else if (stepId === "front" || stepId === "back") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: stepId === "back" ? "Now the back of your licence" : document.type === "licence" ? "Photograph the front of your licence" : "Photograph your passport photo page" }),
    jsx(AnikaBubble, { text: stepId === "back" ? "Now turn it over so I can read the card number on the back." : "Place your ID on a dark, flat surface and fit it inside the frame. I’ll check it and read your details.", questions: false }),
    jsx(Camera, { key: stepId, mode: stepId === "back" ? "back" : document.type === "passport" ? "passport" : "front", label: title, onCaptured: next }),
  ] });
  else if (stepId === "details") {
    const field = (name, label, opts = {}) => jsxs("label", { className: "oid-field", children: [
      jsxs("span", { children: [label, jsx("em", { className: edited[name] ? "is-edited" : "", children: edited[name] ? "Changed by you" : "Read by Anika" })] }),
      jsx("input", { value: fields[name] ?? "", onChange: e => setField(name, e.target.value), ...opts }),
      opts.help && jsx("small", { children: opts.help }),
    ] }, name);
    body = jsxs("div", { className: "oid-stack", children: [
      jsx("h2", { ref: heading, tabIndex: -1, children: "Check your details" }),
      jsx("p", { children: "I read these from your ID. Change anything that’s wrong. Equifax checks them against official records." }),
      jsxs("div", { className: "oid-fields", children: [
        field("firstName", "First name", { autoComplete: "given-name" }), field("middleNames", "Middle names, if on your ID", { autoComplete: "additional-name" }),
        field("lastName", "Last name", { autoComplete: "family-name" }), field("dob", "Date of birth", { placeholder: "DD/MM/YYYY", inputMode: "numeric", autoComplete: "bday" }),
        document.type === "licence" ? jsxs(Fragment, { children: [field("licenceNumber", "Licence number"),
          field("cardNumber", "Card number", { help: "The card number is a separate number on your licence card, often on the back. It changes each time a new card is issued." })] })
          : field("passportNumber", "Passport number"),
        field("address", "Your Australian home address", { autoComplete: "street-address", help: "Where you live now. Equifax checks it against the electoral roll and credit records." }),
      ] }),
      jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", disabled: !fields.firstName || !fields.lastName || !/^\d{2}\/\d{2}\/\d{4}$/.test(fields.dob ?? "") || !fields.address,
        onClick: next, children: "These details are correct" }),
      (!/^\d{2}\/\d{2}\/\d{4}$/.test(fields.dob ?? "") || !fields.address) && jsx("p", { className: "oid-fine", children: "Add your date of birth (DD/MM/YYYY) and home address to continue." }),
    ] });
  }
  else if (stepId === "selfie") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "Now for your selfie" }),
    jsx(AnikaBubble, { text: "Hold your ID next to your chin, photo facing the camera, and look straight at me.", questions: false }),
    jsx(Camera, { mode: "selfie", label: "Selfie holding your ID", onCaptured: next }),
  ] });
  else if (stepId === "liveness") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "Last step: a quick liveness check" }),
    jsx(AnikaBubble, { text: "Follow my prompts and move your head slowly. This proves it’s really you, live.", questions: false }),
    jsx(Liveness, { outcome: simulate, onDone: r => { setLiveness(r.liveness); next(); } }),
  ] });
  else if (stepId === "ready") body = jsxs("div", { className: "oid-stack", children: [
    jsx("h2", { ref: heading, tabIndex: -1, children: "Ready to submit" }),
    jsx(AnikaBubble, { text: "Everything’s in. When you submit, I’ll check your photos and Equifax will check your details.", questions: false }),
    jsx("ul", { className: "oid-checks", children: [
      ["Privacy consent", "Agreed"], [document.type === "licence" ? `${document.state} driver licence` : `${document.country === "Australia" ? "Australian" : document.country} passport`, document.type === "licence" ? "Front and back photographed" : "Photo page photographed"],
      ["Your details", `${fields.firstName} ${fields.lastName} · born ${fields.dob}`], ["Selfie holding your ID", "Taken"],
      ["Liveness check", liveness === "not_completed" ? "Not completed. A person will review it." : "Passed"],
      ...(business ? [["Your role", `${person.role}${state.business?.entityName ? ` of ${titleCase(state.business.entityName)}` : ""}`]] : []),
    ].map(([label, detail]) => jsx(CheckRow, { label, detail, state: label === "Liveness check" && liveness === "not_completed" ? "review" : "done" }, label)) }),
    jsx("button", { type: "button", className: "oid-btn oid-btn-primary oid-btn-wide", onClick: submit, children: "Submit" }),
  ] });

  const showProgress = !result && checking < 0 && !declined;
  return createPortal(jsx("div", { className: "oid-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Verify your identity with OrigoID", children:
    jsxs("div", { className: "oid-phone", children: [
      jsxs("header", { className: "oid-phone-head", children: [
        jsx("img", { src: LOGO, alt: "OrigoID", className: "oid-phone-logo", width: 96, height: 32 }),
        jsx("span", { className: "oid-with", children: "with Anika AI" }),
        jsx("button", { type: "button", className: "oid-close", onClick: onClose, "aria-label": "Close and come back later", children: "✕" }),
      ] }),
      showProgress && jsxs("div", { className: "oid-progress", children: [
        jsx("span", { className: "oid-bar", children: jsx("i", { style: { width: `${((index + 1) / steps.length) * 100}%` } }) }),
        jsxs("span", { className: "oid-progress-text", children: [jsx("span", { children: title }), jsx("span", { children: `Step ${index + 1} of ${steps.length}` })] }),
      ] }),
      jsx("div", { className: "oid-phone-body", children: body }),
      showProgress && index > 0 && jsx("button", { type: "button", className: "oid-back", onClick: back, children: "Back" }),
      jsx("p", { className: "oid-preview-note", children: "Preview: the camera and results are simulated." }),
    ] }) }), window.document.body);
}

const titleCase = text => String(text).toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bPty\b/g, "Pty").replace(/\bLtd\b/g, "Ltd");


/* ── Live: the Lumio API starts each check with OrigoID and records the results (services/api identity) ───────── */
const liveConfig = () => globalThis.__LUMIO_CONFIG__;
const isLive = () => liveConfig()?.runtime === "api";

function liveSession() {
  try { return JSON.parse(sessionStorage.getItem("ul.lumio.session.v1") ?? "null"); } catch { return null; }
}

async function liveCall(method, path) {
  const s = liveSession();
  if (!s?.applicationId || !s?.token) throw new Error("Save your application first, then try again.");
  const base = String(liveConfig()?.apiUrl ?? "").replace(/\/$/, "");
  const r = await fetch(`${base}/v1/applications/${encodeURIComponent(s.applicationId)}/identity${path}`, {
    method, mode: "cors", credentials: "omit", headers: { Authorization: `Bearer ${s.token}` },
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(body?.error?.message ?? "We can't reach identity checks right now. Try again in a few minutes.");
  return body;
}

const LIVE_STATUS = { not_started: "not_started", pending: "in_progress", verified: "verified", review: "review", failed: "failed" };

function OrigoLiveCard({ state, onReady, onSummary }) {
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const business = isBusiness(state);

  const load = useCallback(() => liveCall("GET", "").then(setView).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  // While someone is part way through, check again every 15 seconds (OrigoID sends results to the API).
  useEffect(() => {
    if (!view || !["pending", "not_started"].includes(view.status)) return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [view?.status, load]);
  useEffect(() => {
    if (!view) return;
    const done = ["verified", "review"].includes(view.status);
    onReady?.(done);
    const total = view.people.length, verified = view.people.filter(p => p.status === "verified").length;
    onSummary?.(view.status === "failed" ? { state: "failed", detail: "Someone couldn’t be verified. We’ll help them verify another way." }
      : view.status === "verified" ? { state: "done", detail: total > 1 ? `All ${total} people verified with OrigoID.` : "Verified with OrigoID." }
      : view.status === "review" ? { state: "review", detail: "Submitted to OrigoID. Some results are being reviewed by our team." }
      : { state: "pending", detail: `Pending. ${verified} of ${total} ${total === 1 ? "person" : "people"} verified so far.` });
  }, [view && JSON.stringify(view.people.map(p => p.status)) + view.status]);

  const start = async person => {
    setBusy(person.id); setError(null);
    try {
      const next = await liveCall("POST", `/${encodeURIComponent(person.id)}/start`);
      setView(next);
      const mine = next.people.find(p => p.id === person.id);
      if (person.id === "applicant" && mine?.url) window.open(mine.url, "_blank", "noopener");
    } catch (e) { setError(e.message); } finally { setBusy(null); }
  };

  const people = view?.people ?? [];
  const headline = !view ? "Checking your identity status…" : view.status === "verified" ? "Identity checks complete"
    : view.status === "failed" ? "We need to verify someone another way" : view.status === "review" ? "Identity checks submitted" : "Identity (KYC/AML): pending";
  return jsxs("section", { className: "vstat-card oid-card", "aria-labelledby": "oid-title", children: [
    jsxs("header", { className: "oid-card-head", children: [
      jsx("img", { src: ICON, alt: "", className: "oid-card-icon", width: 44, height: 44 }),
      jsxs("div", { children: [
        jsx("h2", { id: "oid-title", children: "Verify your identity" }),
        jsx("p", { className: "oid-card-sub", children: business
          ? "Lenders must confirm who owns and controls the business before approving the loan. Each director and beneficial owner verifies with OrigoID, and we check the business."
          : "Lenders must confirm who you are before approving a loan. It’s part of our anti money laundering and counter terrorism financing checks." }),
      ] }),
      jsx("img", { src: LOGO, alt: "OrigoID, identity verified", className: "oid-card-logo", width: 120, height: 40 }),
    ] }),
    jsxs("div", { className: `oid-summary oid-summary-${view?.status === "verified" ? "done" : view?.status === "failed" ? "failed" : "todo"}`, role: "status", children: [
      jsx("strong", { children: headline }),
      jsx("span", { children: view?.status === "verified" ? "Thanks. Anything being reviewed is checked by our team before approval."
        : "You can still submit your application now. Complete identification as soon as you can: the lender can’t approve the loan until it’s done. It takes about 3 minutes." }),
    ] }),
    error && jsx("p", { className: "oid-fine oid-error", role: "alert", children: error }),
    jsxs("div", { className: "oid-block", children: [
      jsx("h3", { children: people.length > 1 ? "People to verify" : "Your verification" }),
      jsx("ul", { className: "oid-people", children: people.map(person => {
        const status = LIVE_STATUS[person.status] ?? "not_started";
        const finished = ["verified", "review"].includes(status);
        const mine = person.id === "applicant";
        return jsxs("li", { className: "oid-person", children: [
          jsx("span", { className: "oid-avatar", "aria-hidden": "true", children: person.name.split(" ").map(w => w[0]).slice(0, 2).join("") }),
          jsxs("div", { className: "oid-person-text", children: [
            jsxs("strong", { children: [person.name, mine && people.length > 1 ? " (you)" : ""] }),
            jsx("small", { children: person.role }),
            !mine && status === "in_progress" && jsx("small", { children: "OrigoID has sent them their link by SMS and email." }),
          ] }),
          jsx(Pill, { status }),
          !finished && jsx("div", { className: "oid-person-actions", children: jsx("button", { type: "button", className: "oid-btn oid-btn-primary", disabled: busy === person.id,
            onClick: () => status === "in_progress" && mine && person.url ? window.open(person.url, "_blank", "noopener") : start(person),
            children: busy === person.id ? "Starting…" : mine ? (status === "in_progress" ? "Continue identification" : status === "failed" ? "Try again" : "Start identification")
              : status === "in_progress" ? "Send their link again" : `Send ${person.name.split(" ")[0]} their link` }) }),
        ] }, person.id);
      }) }),
    ] }),
  ] });
}

export function OrigoVerificationCard(props) {
  return isLive() ? jsx(OrigoLiveCard, props) : jsx(OrigoDemoCard, props);
}
