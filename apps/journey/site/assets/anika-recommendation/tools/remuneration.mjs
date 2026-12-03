// Broker remuneration: what Unified Loans earns on each lender product, and what it costs the customer.
// Lender policies (commission, fees.broker_fee_caps, pricing.broker_discretion) set the limits;
// schema/broker-remuneration.json sets Unified Loans' choices inside them. Pure functions, no I/O,
// bundled into the journey page like engine_core.mjs.
//
// remunerate({ p, lenderId, get, settings, baseRate, jsonLogic }) returns
//   { regime, mode, brokeragePct, commissionPct, commission, fee, rateDelta, revenue, known, notes[] }
// rateDelta is added to the customer's rate (brokerage loading, consumer discount as a negative);
// fee is financed into the loan and enters the comparison rate. Revenue never feeds the ranking.

const has = (x) => x !== undefined && x !== null && !Number.isNaN(x);
const r2 = (x) => Math.round(x * 100) / 100;

function pmt(rate, n, pv) {
  const i = rate / 1200;
  return i === 0 ? pv / n : (pv * i) / (1 - (1 + i) ** -n);
}

function settingsFor(settings, lenderId, regime) {
  const base = settings?.[regime] ?? {};
  const ov = settings?.lender_overrides?.[lenderId]?.[regime] ?? {};
  return { ...base, ...ov, origination_fee: { ...(base.origination_fee ?? {}), ...(ov.origination_fee ?? {}) } };
}

/** The lender's cap on the broker's origination / brokerage fee for this loan, in dollars (null = not published). */
export function feeCap(p, get, jsonLogic, facts) {
  const amt = get("application.loan_amount") ?? 0;
  const priv = get("application.sale_type") === "private";
  const caps = (p.fees?.broker_fee_caps ?? []).filter((c) =>
    (c.amount_min == null || amt >= c.amount_min) && (c.amount_max == null || amt <= c.amount_max) && (!c.when || !jsonLogic || jsonLogic.apply(c.when, facts)));
  if (!caps.length) return null;
  const pick = caps.find((c) => /private/i.test(c.description ?? "") === priv) ?? caps[0];
  if (!has(pick.max_fee)) return null; // a % brokerage cap only (commercial), not a dollar fee
  return has(pick.max_pct_of_loan) ? Math.min(pick.max_fee, (amt * pick.max_pct_of_loan) / 100) : pick.max_fee;
}

function interp(table, d) {
  const t = [...table].sort((a, b) => a.rate_reduction_pct - b.rate_reduction_pct);
  if (d <= t[0].rate_reduction_pct) return t[0].commission_pct;
  for (let k = 1; k < t.length; k++) {
    const a = t[k - 1], b = t[k];
    if (d <= b.rate_reduction_pct) return a.commission_pct + ((d - a.rate_reduction_pct) / (b.rate_reduction_pct - a.rate_reduction_pct)) * (b.commission_pct - a.commission_pct);
  }
  return t.at(-1).commission_pct;
}

function scalePct(com, get, jsonLogic, facts) {
  const term = get("application.term_months");
  for (const s of com.scale ?? []) {
    if (s.when && !(jsonLogic && jsonLogic.apply(s.when, facts))) continue;
    if (s.term_min_months != null && !(term >= s.term_min_months)) continue;
    if (s.term_max_months != null && !(term <= s.term_max_months)) continue;
    if (s.relative_to_max) return has(com.max_pct) ? (com.max_pct * s.pct) / 100 : null;
    if (s.pct > 20) continue; // an overs share, not a % of NAF
    return s.pct;
  }
  return com.max_pct ?? null;
}

export function remunerate({ p, lenderId, get, settings, baseRate, jsonLogic, facts }) {
  const regime = p.credit_regime === "commercial" ? "commercial" : "consumer";
  const S = settingsFor(settings, lenderId, regime);
  const com = p.commission ?? {};
  const amt = get("application.loan_amount") ?? 0;
  const naf = has(com.cap_loan_amount) ? Math.min(amt, com.cap_loan_amount) : amt;
  const term = get("application.term_months") ?? 60;
  const notes = [];
  let mode = "unknown", brokeragePct = 0, commissionPct = null, commission = 0, rateDelta = 0, known = true;

  // ---- fee (origination / documentation / brokerage fee in dollars) ----
  const cap = feeCap(p, get, jsonLogic, facts);
  const fs = S.origination_fee ?? {};
  let fee = 0;
  // No published cap: charge the default amount rather than nothing, so a lender with missing fee data never
  // looks cheaper to the customer than one that publishes its cap.
  if (fs.mode === "lender_max") fee = cap ?? fs.amount ?? 0;
  else if (fs.mode === "fixed") fee = has(cap) ? Math.min(fs.amount ?? 0, cap) : fs.amount ?? 0;
  if (regime === "consumer" && has(S.max_fee_pct_of_loan)) fee = Math.min(fee, (amt * S.max_fee_pct_of_loan) / 100);
  if (fs.mode === "fixed" && has(cap) && (fs.amount ?? 0) > cap) notes.push(`Fee capped at the lender's $${Math.round(cap).toLocaleString("en-AU")}`);
  if (fs.mode === "lender_max" && !has(cap) && fee) notes.push(`Fee cap not published: default $${Math.round(fee).toLocaleString("en-AU")} used`);

  if (regime === "commercial") {
    const target = S.brokerage_pct ?? 0;
    // Terms not published: assume the market-typical loading (settings), so missing data never looks cheaper
    const assumed = S.assumed_loading_when_unknown;
    const stated = (com.brokerage_loading ?? []).find((e) => !e.when || (jsonLogic && jsonLogic.apply(e.when, facts)));
    const unknownTerms = !stated && !(com.basis === "rate_based" && p.pricing?.rate_basis === "base_plus_margin") && !has(com.max_pct);
    const L = stated ?? (unknownTerms && assumed ? { ...assumed, max_pct: (p.fees?.broker_fee_caps ?? []).map((c) => c.max_pct_of_loan).filter(has)[0] ?? assumed.max_pct } : null);
    if (!stated && L) { known = false; notes.push(`Brokerage terms not published: market-typical loading assumed (rates include ${L.included_pct}%, +${L.rate_per_pct}% per 1%)`); }
    const pctCap = (p.fees?.broker_fee_caps ?? []).map((c) => c.max_pct_of_loan).filter(has);
    if (L) {
      mode = "brokerage";
      const max = Math.min(L.max_pct ?? Infinity, S.max_brokerage_pct ?? Infinity);
      brokeragePct = Math.min(target, max);
      if (target > max) notes.push(`Brokerage capped at ${max}%`);
      let excess = Math.max(0, brokeragePct - L.included_pct);
      if (L.round_up_part) excess = Math.ceil(excess - 1e-9);
      rateDelta = excess * L.rate_per_pct;
      commissionPct = brokeragePct;
      if (rateDelta) notes.push(`${brokeragePct}% brokerage adds ${r2(rateDelta)}% p.a. (rates include ${L.included_pct}%)`);
    } else if (com.basis === "rate_based" && p.pricing?.rate_basis === "base_plus_margin") {
      mode = "margin";
      const maxLoad = scalePct({ ...com, scale: (com.scale ?? []).filter((s) => s.pct <= 20) }, get, jsonLogic, facts) ?? Infinity;
      const m = Math.min(S.rate_margin_pct ?? 0, maxLoad);
      rateDelta = m;
      const share = (com.scale ?? []).filter((s) => s.pct > 20 && (!s.when || (jsonLogic && jsonLogic.apply(s.when, facts)))).at(-1)?.pct;
      if (has(baseRate) && has(share)) {
        const months = Math.min(term, 60), i = (baseRate + m) / 1200, diff = pmt(baseRate + m, term, amt) - pmt(baseRate, term, amt);
        commission = (share / 100) * diff * ((1 - (1 + i) ** -months) / i);
        commissionPct = (100 * commission) / Math.max(amt, 1);
        notes.push(`${m}% p.a. margin; ${share}% overs share over ${months} months`);
      } else { known = false; notes.push(`${m}% p.a. margin; commission per the lender's multiplier (not in the documents)`); }
    } else if (has(com.max_pct) || pctCap.length) {
      mode = "brokerage";
      const max = Math.min(com.max_pct ?? pctCap[0], S.max_brokerage_pct ?? Infinity);
      brokeragePct = Math.min(target, max);
      commissionPct = brokeragePct;
      if (!has(com.max_pct)) notes.push("Rate loading for brokerage not stated: assumed none");
    } else { known = false; notes.push("Commission not in the documents supplied"); }
    if (mode === "brokerage") commission = (naf * brokeragePct) / 100;
  } else {
    // consumer: the lender sets the rate; the broker may only discount it (and take less), never raise it
    const disc = p.pricing?.broker_discretion ?? {};
    const maxDisc = Math.min(disc.max_rate_discount_pct ?? (disc.commission_trade ? Math.max(...disc.commission_trade.map((t) => t.rate_reduction_pct)) : 0),
                             settings?.guardrails?.consumer_max_rate_discount_pct ?? 2);
    const d = Math.min(S.rate_discount_pct ?? 0, maxDisc);
    if ((S.rate_discount_pct ?? 0) > 0 && maxDisc === 0) notes.push("Lender sets the rate: no broker discount");
    rateDelta = -d;
    const L = (com.brokerage_loading ?? [])[0];
    if (L) {
      mode = "brokerage";
      brokeragePct = S.allow_rate_linked_brokerage ? Math.min(settings?.commercial?.brokerage_pct ?? 0, L.max_pct ?? 0) : L.included_pct;
      rateDelta += Math.max(0, brokeragePct - L.included_pct) * L.rate_per_pct;
      commissionPct = brokeragePct;
      commission = (naf * brokeragePct) / 100;
      notes.push(S.allow_rate_linked_brokerage ? "Rate-linked brokerage on consumer credit: compliance sign-off required" : "Rate-linked brokerage switched off for consumer credit (flex ban)");
    } else if (disc.commission_trade) {
      mode = "dial";
      commissionPct = interp(disc.commission_trade, d);
      commission = (naf * commissionPct) / 100;
      if (d) notes.push(`${d}% p.a. discount: commission ${r2(commissionPct)}% (lender's trade table)`);
    } else if (com.basis === "pct_of_naf") {
      mode = "commission";
      commissionPct = scalePct(com, get, jsonLogic, facts);
      if (has(commissionPct)) {
        if (d) { known = false; notes.push("Discount reduces commission; reduction not in the documents"); }
        commission = (naf * commissionPct) / 100;
      } else { known = false; notes.push("Commission % not in the documents"); }
    } else {
      mode = fee ? "fee_only" : "unknown";
      if (com.basis === "rate_based") { known = false; notes.push(d ? "Commission tied to the rate discount (amount not in the documents)" : "Rate-based commission (amount not in the documents)"); }
      else if (com.basis === "flat") { known = false; notes.push("Flat commission (amount not in the documents)"); }
      else if (com.basis === "none") notes.push("Lender pays no commission");
      else { known = false; notes.push("Commission not in the documents supplied"); }
    }
  }
  return { regime, mode, brokeragePct: r2(brokeragePct), commissionPct: has(commissionPct) ? r2(commissionPct) : null, commission: Math.round(commission),
           fee: Math.round(fee), feeCap: cap, rateDelta: r2(rateDelta) || 0, revenue: Math.round(commission + fee), known, notes };
}
