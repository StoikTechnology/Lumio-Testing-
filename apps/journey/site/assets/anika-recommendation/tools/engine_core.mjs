// Engine core: journey product -> routed lender products -> knock-outs, refers, tier, rate cell, loadings,
// predicted rate and the ranked top 3. Pure functions, no I/O, so the same code runs in Node (the CLI,
// tools/evaluate_rules.mjs) and in the browser (journey-preview.html, bundled by tools/build_journey_preview.py).
//
// evaluate({ flat, leaf, leaves, policies, model, jsonLogic }) returns
//   { stop, facts, risk, results: [...], top3: [...] }
// Every reason carries a JSON pointer into its policy file so evidence quotes can be shown next to it.
import { cri, predict } from "./pricing_model.mjs";
import { remunerate } from "./remuneration.mjs";

export const ASSESSMENT_RATE = 12; // % p.a. used to estimate the new loan's repayment for servicing ratios
const has = (x) => x !== undefined && x !== null && !Number.isNaN(x);

// Australian resident tax, 2026-27 rates (15% bracket from 1 July 2026) plus 2% Medicare levy. Used only to
// estimate net income when the journey has gross income and the lender's rule reads net income.
export function estimateNetAnnual(gross) {
  const g = Math.max(0, gross);
  let tax = 0;
  if (g > 190000) tax = 51370 + 0.45 * (g - 190000);
  else if (g > 135000) tax = 31020 + 0.37 * (g - 135000);
  else if (g > 45000) tax = 4020 + 0.3 * (g - 45000);
  else if (g > 18200) tax = 0.15 * (g - 18200);
  const medicare = g > 27222 ? 0.02 * g : 0;
  return g - tax - medicare;
}

const GOVT = new Set(["age_pension", "pension_supplement", "veterans_affairs_pension", "disability_support_pension", "carer_payment", "carers_allowance",
  "family_tax_benefit_a", "family_tax_benefit_b", "rent_assistance", "jobseeker_newstart", "parenting_payment", "centrelink_other", "family_allowance"]);

/** The product choice and the answers given so far -> the flat fact map the rules read (derived facts filled in). */
export function deriveFacts(input, leaf, now = new Date()) {
  const flat = { ...input };
  const powertrain = flat["asset.powertrain"];
  if (powertrain && powertrain !== "other") {
    flat["asset.is_battery_electric"] = powertrain === "bev";
    flat["asset.is_green"] = ["bev", "phev"].includes(powertrain);
  }

  for (const [k, v] of Object.entries(leaf?.sets_facts ?? {})) if (flat[k] === undefined) flat[k] = v;
  if (flat["application.credit_regime"] === undefined && (leaf?.regime ?? leaf?.credit_regime)) flat["application.credit_regime"] = leaf.regime ?? leaf.credit_regime;
  if (typeof flat["asset.make"] === "string") flat["asset.make"] = flat["asset.make"].trim().toLowerCase();
  const year = now.getFullYear();
  const term = flat["application.term_months"];
  if (flat["asset.build_year"] != null && term != null) {
    flat["asset.age_at_start_years"] ??= year - flat["asset.build_year"];
    flat["asset.age_at_end_years"] ??= year - flat["asset.build_year"] + term / 12;
  }
  if (flat["income.net_weekly"] == null && flat["income.net_monthly"] != null) flat["income.net_weekly"] = (flat["income.net_monthly"] * 12) / 52;
  const purchase = ["dealer", "private"].includes(flat["application.sale_type"]);
  const purchasePrice = flat["asset.purchase_price"];
  const assetValue = flat["asset.value"];
  const depositBasis = purchase && purchasePrice > 0 ? purchasePrice : assetValue;
  if (flat["application.deposit_amount"] != null && depositBasis > 0)
    flat["application.deposit_pct"] ??= 100 * flat["application.deposit_amount"] / depositBasis;
  const securityValue = purchase && purchasePrice > 0 && assetValue > 0 ? Math.min(purchasePrice, assetValue) : assetValue;
  if (flat["asset.lvr_pct"] == null && flat["application.loan_amount"] != null && securityValue > 0)
    flat["asset.lvr_pct"] = 100 * flat["application.loan_amount"] / securityValue;
  if (flat["application.purpose_count"] == null && Array.isArray(flat["application.purposes"])) flat["application.purpose_count"] = flat["application.purposes"].length;
  if (flat["applicant.age_at_maturity"] == null && flat["applicant.age"] != null && term != null) flat["applicant.age_at_maturity"] = flat["applicant.age"] + term / 12;
  const other = Array.isArray(flat["income.other_sources"]) ? flat["income.other_sources"].filter((x) => x && typeof x === "object") : [];
  if (flat["income.centrelink_share_pct"] == null && flat["income.gross_annual"] != null && other.length) {
    const govt = other.filter((x) => GOVT.has(x.type)).reduce((a, x) => a + (+x.amount || 0), 0);
    const total = flat["income.gross_annual"] + other.filter((x) => !GOVT.has(x.type)).reduce((a, x) => a + (+x.amount || 0), 0) + govt;
    if (total > 0) flat["income.centrelink_share_pct"] = (100 * govt) / total;
  }
  if (flat["income.net_monthly"] == null && flat["income.net_weekly"] == null && flat["income.gross_annual"] != null) {
    flat["income.net_monthly"] = estimateNetAnnual(flat["income.gross_annual"]) / 12;
    flat["income.net_weekly"] = (flat["income.net_monthly"] * 12) / 52;
    flat["$net_income_estimated"] = true;
  }
  // Servicing (facts.json marks these source "engine"): the proposed repayment is assessed at ASSESSMENT_RATE p.a.
  // because each lender's own rate is not known until it is priced; existing debts come from the liabilities list.
  const net = flat["income.net_monthly"] ?? (flat["income.net_weekly"] != null ? (flat["income.net_weekly"] * 52) / 12 : undefined);
  const amt = flat["application.loan_amount"];
  if (net > 0 && amt > 0 && term > 0) {
    const liabilities = flat["liabilities.list"];
    const monthlyPayments = Array.isArray(liabilities) ? liabilities.map(item => item?.repayment_monthly ?? item?.amount) : null;
    const debts = monthlyPayments?.every(value => Number.isFinite(value) && value >= 0)
      ? monthlyPayments.reduce((total, value) => total + value, 0) : undefined;
    const balloon = (amt * (flat["application.balloon_pct"] || 0)) / 100;
    const i = ASSESSMENT_RATE / 1200, repay = ((amt - balloon / (1 + i) ** term) * i) / (1 - (1 + i) ** -term);
    flat["servicing.repayment_to_net_monthly_pct"] ??= (100 * repay) / net;
    if (debts != null) flat["servicing.commitments_to_net_monthly_pct"] ??= (100 * (repay + debts)) / net;
    if (debts != null && flat["expenses.declared_monthly"] != null && flat["expenses.housing_monthly"] != null) {
      const living = Math.max(flat["expenses.declared_monthly"], flat["expenses.observed_monthly"] ?? 0);
      flat["servicing.net_surplus_monthly"] ??= net - living - flat["expenses.housing_monthly"] - debts - repay;
    }
    flat["$servicing_estimated"] = true;
  }
  // Visa: months between visa expiry and the end of the loan (negative = the visa ends first).
  if (flat["applicant.visa_expiry"] && term != null && flat["applicant.months_to_visa_expiry_at_maturity"] == null) {
    const exp = new Date(flat["applicant.visa_expiry"]);
    if (!Number.isNaN(exp.getTime())) flat["applicant.months_to_visa_expiry_at_maturity"] = (exp.getFullYear() - year) * 12 + (exp.getMonth() - now.getMonth()) - term;
  }
  return flat;
}

export function nest(flat) {
  const facts = {};
  for (const [k, v] of Object.entries(flat)) {
    if (k.startsWith("$")) continue;
    const parts = k.split(".");
    let o = facts;
    parts.slice(0, -1).forEach((p) => (o = o[p] ??= {}));
    o[parts.at(-1)] = v;
  }
  return facts;
}

/** Product-level check from the taxonomy (GVM band, asset type). Returns null or a stop. */
export function productStop(leaf, leaves, get) {
  const gvm = get("asset.gvm_tonnes");
  if (gvm != null && ((leaf.gvm_max_tonnes != null && gvm > leaf.gvm_max_tonnes) || (leaf.gvm_min_tonnes != null && gvm <= leaf.gvm_min_tonnes))) {
    const better = Object.values(leaves).find((l) => l.category === leaf.category && (l.gvm_max_tonnes !== undefined || l.gvm_min_tonnes !== undefined) && (l.gvm_min_tonnes ?? 0) < gvm && gvm <= (l.gvm_max_tonnes ?? Infinity));
    return { code: "GVM_OUTSIDE_BAND", message: `GVM ${gvm} t is outside this product's band.`, better: better ? { id: better.id, label: better.label } : null };
  }
  if (leaf.asset_types && get("asset.type") && !leaf.asset_types.includes(get("asset.type")))
    return { code: "ASSET_TYPE_NOT_IN_PRODUCT", message: `Asset type '${get("asset.type")}' does not belong to ${leaf.id}.`, better: null };
  return null;
}

/** Every fact name a JsonLogic expression reads ({"var": "a.b"}; a var with a default is not counted). */
export function varsOf(logic, out = []) {
  if (Array.isArray(logic)) logic.forEach((x) => varsOf(x, out));
  else if (logic && typeof logic === "object") {
    for (const [op, arg] of Object.entries(logic)) {
      if (op === "var") {
        const name = Array.isArray(arg) ? (arg.length > 1 ? null : arg[0]) : arg;
        if (typeof name === "string" && name && !out.includes(name)) out.push(name);
      } else varsOf(arg, out);
    }
  }
  return out;
}

export function bureauScoreFact({ bureau, score_type }) {
  return {
    'equifax:comprehensive': 'credit.equifax_comprehensive',
    'equifax:consumer_only': 'credit.equifax_consumer_only',
    'equifax:one_score': 'credit.equifax_one_score',
    'equifax:commercial': 'credit.equifax_commercial_score',
    'equifax:director': 'business.director_min_score',
    'experian:comprehensive': 'credit.experian_score',
    'experian:commercial': 'credit.experian_commercial_score',
    'illion:one_score': 'credit.illion_one_score',
  }[bureau + ':' + score_type];
}

export function evaluate({ flat: input, leaf, leaves, policies, model, jsonLogic, now, pendingOnMissing = false, remuneration = null }) {
  const flat = deriveFacts(input, leaf, now);
  const facts = nest(flat);
  const get = (p) => p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), facts);
  const stop = productStop(leaf, leaves, get);
  if (stop) return { stop, flat, facts, risk: null, results: [], top3: [], routed: 0 };

  const routed = [];
  policies.forEach((doc, di) => doc.products.forEach((p, pi) => {
    const requestedStructure = flat["application.finance_structure"];
    if (p.offers?.includes(leaf.id) &&
        (!requestedStructure || requestedStructure === "no_preference" || requestedStructure === p.finance_structure)) routed.push({ doc, di, p, pi });
  }));

  const propertyBacked = () => get("business.property_backed") ?? get("applicant.is_property_owner");

  // Typed checks read the product's typed fields; each reason carries a pointer to the field it came from.
  function typedChecks(p, base) {
    const out = [], refer = [];
    const K = (code, ptr) => out.push({ code, ptr: base + ptr });
    const amt = get("application.loan_amount"), term = get("application.term_months");
    const a = p.loan?.amount, t = p.loan?.term;
    if (a?.min != null && amt < a.min) K(`LOAN_BELOW_MIN (${a.min})`, "/loan/amount");
    if (a?.max != null && amt > a.max) K(`LOAN_ABOVE_MAX (${a.max})`, "/loan/amount");
    if (t?.allowed_months && term != null && !t.allowed_months.includes(term)) K(`TERM_NOT_OFFERED (${t.allowed_months.join("/")})`, "/loan/term");
    if (t?.min_months != null && term < t.min_months) K("TERM_BELOW_MIN", "/loan/term");
    if (t?.max_months != null && term > t.max_months) K("TERM_ABOVE_MAX", "/loan/term");
    const res = p.applicant?.residency?.accepted;
    if (res && get("applicant.residency_status") != null && !res.includes(get("applicant.residency_status"))) K("RESIDENCY_NOT_ACCEPTED", "/applicant/residency");
    if (p.applicant?.min_age_years && get("applicant.age") < p.applicant.min_age_years) K("AGE_BELOW_MIN", "/applicant/min_age_years");
    if (p.credit_regime === "consumer") {
      const types = p.employment?.types;
      const ei = types?.findIndex((e) => e.type === get("employment.type")) ?? -1;
      const emp = ei >= 0 ? types[ei] : undefined;
      // Explicitly not accepted -> decline; not mentioned by the lender -> refer (unknown is never a pass or a decline)
      if (types && emp && !emp.accepted) K("EMPLOYMENT_TYPE_NOT_ACCEPTED", `/employment/types/${ei}`);
      else if (types && !emp && get("employment.type") != null) refer.push({ code: "EMPLOYMENT_TYPE_NOT_STATED", ptr: base + "/employment/types" });
      else if (emp?.min_months != null && get("employment.months_in_role") < emp.min_months) K(`EMPLOYMENT_TENURE (${emp.min_months}m)`, `/employment/types/${ei}`);
      if (p.income?.min_gross_annual && get("income.gross_annual") < p.income.min_gross_annual) K("INCOME_BELOW_MIN", "/income/min_gross_annual");
    }
    (p.credit?.scores ?? []).forEach((criterion, index) => {
      if (criterion.stage === "broker_pre_submission" || criterion.scope) return;
      const field = bureauScoreFact(criterion);
      const ptr = `/credit/scores/${index}`;
      if (!field) {
        if (criterion.min != null) refer.push({ code: "VERIFY_LENDER_SCORE_MODEL", ptr: base + ptr });
        return;
      }
      const score = get(field);
      if (score != null && score < criterion.min) K(`SCORE_BELOW_MIN (${criterion.min})`, ptr);
    });
    const accepted = p.security_asset?.asset_types_accepted;
    if (leaf.security === "secured" && accepted && get("asset.type") && !accepted.includes(get("asset.type"))) K("ASSET_TYPE_NOT_ACCEPTED", "/security_asset/asset_types_accepted");
    const gvm = get("asset.gvm_tonnes");
    const ci = p.security_asset?.asset_classes?.findIndex((c) => c.asset_types?.includes(get("asset.type")) &&
      (c.gvm_max_tonnes == null || (gvm != null && gvm <= c.gvm_max_tonnes)) &&
      (c.gvm_min_tonnes == null || (gvm != null && gvm > c.gvm_min_tonnes))) ?? -1;
    const cls = ci >= 0 ? p.security_asset.asset_classes[ci] : undefined;
    const maxEot = cls?.max_age_at_end_years ?? p.security_asset?.max_asset_age_at_end_years;
    if (maxEot != null && get("asset.age_at_end_years") > maxEot) K(`ASSET_TOO_OLD_AT_END (${maxEot}y)`, cls?.max_age_at_end_years != null ? `/security_asset/asset_classes/${ci}` : "/security_asset/max_asset_age_at_end_years");
    if (p.credit?.unpaid_defaults?.accepted === false && get("credit.unpaid_default_count") > 0) K("UNPAID_DEFAULTS", "/credit/unpaid_defaults");
    if (p.credit?.file_min_age_months && get("credit.file_age_months") < p.credit.file_min_age_months) K("CREDIT_FILE_TOO_NEW", "/credit/file_min_age_months");
    // Commercial: doc level gates and amount caps
    const dl = p.commercial?.doc_levels ?? [];
    const levels = dl.map((d, i) => ({ d, i })).filter(({ d }) => d.level === get("business.doc_level"));
    if (p.commercial?.doc_levels && get("business.doc_level") != null && !levels.length) K(`DOC_LEVEL_NOT_OFFERED (${get("business.doc_level")})`, "/commercial/doc_levels");
    const pick = levels.find(({ d }) => (d.exposure_min ?? 0) <= amt && amt <= (d.exposure_max ?? Infinity)) ?? levels[0];
    if (pick) {
      const { d: lvl, i } = pick, ptr = `/commercial/doc_levels/${i}`, L = lvl.level.toUpperCase();
      if (lvl.min_abn_months != null && get("business.abn_months") < lvl.min_abn_months) K(`ABN_TOO_NEW_FOR_${L} (${lvl.min_abn_months}m)`, ptr);
      const shortGstException = p.product_id === "dynamoney_commercial_asset" && L === "EASY_DOC" &&
        get("business.abn_months") >= 24 && get("business.gst_months") >= 1;
      if (!shortGstException && lvl.min_gst_months && get("business.gst_months") < lvl.min_gst_months) K(`GST_TOO_NEW_FOR_${L} (${lvl.min_gst_months}m)`, ptr);
      if (lvl.min_director_score != null && get("business.director_min_score") < lvl.min_director_score) K(`DIRECTOR_SCORE_BELOW_${L} (${lvl.min_director_score})`, ptr);
      if (lvl.exposure_max != null && amt > lvl.exposure_max) K(`ABOVE_${L}_EXPOSURE (${lvl.exposure_max})`, ptr);
    }
    return { out, refer };
  }

  function matchCell(c, tier) {
    const term = get("application.term_months"), age = get("asset.age_at_start_years"), eot = get("asset.age_at_end_years");
    const checks = [
      [c.tier_id, () => c.tier_id === tier], [c.tier_ids, () => c.tier_ids.includes(tier)],
      [c.security, () => c.security === get("application.security")], [c.rate_type, () => c.rate_type === (get("application.rate_type") ?? c.rate_type)],
      [c.term_min_months, () => term >= c.term_min_months], [c.term_max_months, () => term <= c.term_max_months],
      [c.asset_condition, () => (c.asset_condition === "new_or_demo" ? ["new", "demo"].includes(get("asset.condition")) : c.asset_condition === get("asset.condition"))],
      [c.asset_age_min_years, () => age >= c.asset_age_min_years], [c.asset_age_max_years, () => age <= c.asset_age_max_years],
      [c.build_year_min, () => get("asset.build_year") >= c.build_year_min], [c.build_year_max, () => get("asset.build_year") <= c.build_year_max],
      [c.eot_age_max_years, () => eot <= c.eot_age_max_years], [c.asset_types, () => c.asset_types.includes(get("asset.type"))],
      // GVM bounds apply only to assets that have a GVM (vehicles), not to equipment in the same class
      [c.gvm_min_tonnes, () => get("asset.gvm_tonnes") == null || get("asset.gvm_tonnes") > c.gvm_min_tonnes], [c.gvm_max_tonnes, () => get("asset.gvm_tonnes") == null || get("asset.gvm_tonnes") <= c.gvm_max_tonnes],
      [c.asset_backed, () => c.asset_backed === propertyBacked()], [c.amount_min, () => get("application.loan_amount") >= c.amount_min],
      [c.amount_max, () => get("application.loan_amount") <= c.amount_max],
      // Score-band cells (e.g. MONEYME 900+, 850-899): the customer's Equifax score must fall in the band; unknown = no match
      [c.score_min, () => (get("credit.equifax_comprehensive") ?? get("credit.equifax_consumer_only")) >= c.score_min],
      [c.score_max, () => (get("credit.equifax_comprehensive") ?? get("credit.equifax_consumer_only")) <= c.score_max],
      [c.abn_min_months, () => get("business.abn_months") >= c.abn_min_months], [c.abn_max_months, () => get("business.abn_months") <= c.abn_max_months],
      [c.gst_min_months, () => get("business.gst_months") >= c.gst_min_months], [c.gst_max_months, () => get("business.gst_months") <= c.gst_max_months],
      [c.entity_types, () => c.entity_types.includes(get("business.entity_type"))], [c.doc_level, () => c.doc_level === get("business.doc_level")],
      [c.when, () => jsonLogic.apply(c.when, facts)],
    ];
    return checks.every(([v, test]) => v === undefined || test());
  }

  function assess(p, tier, base) {
    const typed = typedChecks(p, base);
    const knock = typed.out, refer = typed.refer, caps = [], adj = [], docs = [], pending = [];
    facts.lender = { ...(facts.lender ?? {}), tier };
    (p.rules ?? []).forEach((r, ri) => {
      if (["info", "set_tier"].includes(r.effect.type)) return;
      if (r.when !== undefined && !jsonLogic.apply(r.when, facts)) return;
      const hit = { code: r.effect.reason_code ?? r.rule_id, rule_id: r.rule_id, text: r.description, ptr: `${base}/rules/${ri}` };
      // Live journey: a decline or refer that fired only because a fact it reads is not known yet is held as
      // pending (unknown is never a decline). The CLI passes complete applicant files and keeps the old behaviour.
      // Caps too: a "restricted borrower" cap that fires only because the credit file isn't known yet is pending.
      if (pendingOnMissing && (["decline", "refer"].includes(r.effect.type) || r.effect.type.startsWith("cap_"))) {
        const reads = varsOf(r.when);
        const missing = reads.filter((v) => !v.startsWith("lender.") && get(v) === undefined);
        // A "no grade" rule reads lender.tier: it is only final once every fact the grading rules read is known.
        if (reads.some((v) => v.startsWith("lender.tier")))
          (p.rules ?? []).filter((t) => t.effect.type === "set_tier").forEach((t) => varsOf(t.when).forEach((v) => {
            if (!v.startsWith("lender.") && get(v) === undefined && !missing.includes(v)) missing.push(v);
          }));
        // Held only if a value for the missing facts could stop the rule firing: an "A or B" rule whose known half
        // already fires is final. Probe the missing facts with contrasting values; firing under every probe = final.
        // Also probe with the values the rule itself names (an allowed licence type, a listed purpose), alone and as a
        // one item list, so a rule like "licence not in [open, full, p1, p2]" isn't final just because no probe matched.
        const named = [];
        (function walk(n) {
          if (typeof n === "string") { if (!named.includes(n)) named.push(n); }
          else if (Array.isArray(n)) n.forEach(walk);
          else if (n && typeof n === "object") for (const [k, v] of Object.entries(n)) if (k !== "var") walk(v);
        })(r.when ?? null);
        const probes = [0, 1e9, -1e9, true, false, "none", ...named, ...named.map((x) => [x])];
        const decided = missing.length && probes.every((probe) => {
          const f2 = JSON.parse(JSON.stringify(facts));
          for (const v of missing) { const ks = v.split("."); let o = f2; ks.slice(0, -1).forEach((k) => (o = o[k] ??= {})); o[ks.at(-1)] = probe; }
          // a "no grade" rule: re-run the grading rules under the probe before testing it
          if (reads.some((v) => v.startsWith("lender.tier"))) {
            let t; (p.rules ?? []).filter((x) => x.effect.type === "set_tier").forEach((x) => { if (x.when === undefined || jsonLogic.apply(x.when, f2)) t = x.effect.tier_id; });
            f2.lender = { ...(f2.lender ?? {}), tier: t };
          }
          return !!jsonLogic.apply(r.when, f2);
        });
        if (missing.length && !decided) return pending.push({ ...hit, effect: r.effect.type, missing });
      }
      if (r.effect.type === "decline") knock.push(hit);
      else if (r.effect.type === "refer") refer.push(hit);
      else if (r.effect.type.startsWith("cap_")) caps.push([r.effect.type.slice(4), r.effect.value, hit]);
      else if (r.effect.type === "rate_adjustment") adj.push({ ...hit, value: r.effect.value });
      else if (r.effect.type === "require_document") docs.push({ ...hit, document: r.effect.document });
    });
    const amtCaps = caps.filter(([k]) => k === "loan_amount");
    const amtCap = amtCaps.reduce((m, c) => (m && m[1] <= c[1] ? m : c), null);
    if (amtCap && get("application.loan_amount") > amtCap[1]) knock.push({ ...amtCap[2], code: `AMOUNT_ABOVE_CAP (${amtCap[1]})` });
    const termCaps = caps.filter(([k]) => k === "term");
    const termCap = termCaps.reduce((m, c) => (m && m[1] <= c[1] ? m : c), null);
    if (termCap && get("application.term_months") > termCap[1]) knock.push({ ...termCap[2], code: `TERM_ABOVE_CAP (${termCap[1]})` });
    return { tier, knock, refer, adj, docs, pending };
  }

  const risk = cri(get, model);
  const results = [];
  for (const { doc, di, p, pi } of routed) {
    const base = `/products/${pi}`;
    // Tier from the lender's own tier rules (set_tier: last match wins, so rules run lowest to highest grade).
    // A lender with tier rules never inherits a tier fact meant for another lender.
    const tierRules = (p.rules ?? []).map((r, ri) => ({ r, ri })).filter(({ r }) => r.effect.type === "set_tier");
    let tier = tierRules.length ? undefined : get("lender.tier");
    let tierRule = null;
    const savedTier = facts.lender?.tier;
    for (const { r, ri } of tierRules) if (r.when === undefined || jsonLogic.apply(r.when, facts)) { tier = r.effect.tier_id; tierRule = { rule_id: r.rule_id, text: r.description, ptr: `${base}/rules/${ri}` }; }
    let res;
    if (!tierRules.length && p.pricing?.tier_selection === "best_qualifying" && p.pricing.tiers?.length) {
      // No tier rules: try each tier best-first and price at the first one the applicant passes
      const tries = p.pricing.tiers.map((t) => assess(p, t.tier_id, base));
      res = tries.find((r) => !r.knock.length) ?? tries.reduce((a, b) => (b.knock.length < a.knock.length ? b : a)); // none pass: show the closest tier
      tier = res.tier;
    } else res = assess(p, tier, base);
    const { knock, refer, adj, docs, pending } = res;
    facts.lender = { ...(facts.lender ?? {}), tier: savedTier };
    const cells = p.pricing?.rate_cells ?? [];
    const ci = cells.findIndex((c) => { facts.lender.tier = tier; const m = matchCell(c, tier); facts.lender.tier = savedTier; return m; });
    const cell = ci >= 0 ? cells[ci] : undefined;
    const load = adj.reduce((a, b) => a + b.value, 0);
    const uniq = (xs) => [...new Map(xs.map((x) => [x.code, x])).values()];
    const verdict = knock.length ? "decline" : refer.length ? "refer" : "pass";
    let pred = predict({ p, cell, load, tier, knock, refer, get, model, risk });
    // Unified Loans' remuneration settings move the customer's rate (brokerage loading, consumer discount) and
    // add the broker fee to the comparison rate; the ranking below therefore reflects what the customer pays.
    let rem = null;
    if (remuneration) {
      facts.lender = { ...(facts.lender ?? {}), tier };
      rem = remunerate({ p, lenderId: doc.lender.lender_id, get, settings: remuneration, baseRate: pred?.rate, jsonLogic, facts });
      facts.lender = { ...(facts.lender ?? {}), tier: savedTier };
      if (pred) pred = predict({ p, cell, load: load + rem.rateDelta, tier, knock, refer, get, model, risk, extraUpfront: rem.fee });
    }
    const tierSeg = p.pricing?.tiers?.find((t) => t.tier_id === tier)?.market_segment;
    results.push({
      lender: doc.lender.name, policyIndex: di, productIndex: pi, product: p.name, productId: p.product_id, status: doc.version.status,
      version: doc.version, segment: p.market_segment, tierSegment: tierSeg && tierSeg !== p.market_segment ? tierSeg : null,
      tier, tierRule, tierLabel: p.pricing?.tiers?.find((t) => t.tier_id === tier)?.label, inheritedTier: tier && tier === get("lender.tier"),
      verdict, knock: uniq(knock), refer: uniq(refer), pending: uniq(pending), adj, docs: uniq(docs.map((d) => ({ ...d, code: d.document }))),
      cell, cellPtr: ci >= 0 ? `${base}/pricing/rate_cells/${ci}` : null, load,
      pred: pred && !knock.length ? pred : null, predIfAccepted: pred, rem,
    });
  }
  const top3 = results.filter((r) => r.pred).sort((a, b) => b.pred.score - a.pred.score).slice(0, 3);
  return { stop: null, flat, facts, risk, results, top3, routed: routed.length };
}
