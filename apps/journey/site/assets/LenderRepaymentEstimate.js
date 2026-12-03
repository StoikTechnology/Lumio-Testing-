import catalog from "./anika-recommendation/catalog.mjs";
import logic from "./anika-recommendation/logic.mjs";
import { nest, varsOf } from "./anika-recommendation/tools/engine_core.mjs";

const products = new Map(catalog.policies.flatMap(doc => doc.products.map(product => [product.product_id, {doc,product}])));
const finite = value => typeof value === "number" && Number.isFinite(value);

export function monthlyRepayment({ amount, months, rate, balloon = 0 }) {
  if (![amount, months, rate, balloon].every(finite) || amount <= 0 ||
      months <= 0 || !Number.isInteger(months) || rate < 0 || balloon < 0 || balloon > amount) return null;
  const monthly = rate / 1200;
  if (monthly === 0) return (amount - balloon) / months;
  const factor = Math.exp(-months * Math.log1p(monthly));
  return (amount - balloon * factor) * monthly / (1 - factor);
}

function cellFit(cell, facts, row) {
  let unresolved = false;
  const bound = (field, low, high) => {
    if (low == null && high == null) return true;
    if (!finite(facts[field])) { unresolved = true; return true; }
    return (low == null || facts[field] >= low) && (high == null || facts[field] <= high);
  };
  for (const [field,low,high] of [
    ["application.loan_amount",cell.amount_min,cell.amount_max],
    ["application.term_months",cell.term_min_months,cell.term_max_months],
    ["asset.age_at_start_years",cell.asset_age_min_years,cell.asset_age_max_years],
    ["asset.build_year",cell.build_year_min,cell.build_year_max],
    ["asset.age_at_end_years",cell.asset_age_end_min_years,cell.asset_age_end_max_years],
    ["asset.age_at_end_years",undefined,cell.eot_age_max_years],
    ["asset.lvr_pct",cell.lvr_min_pct,cell.lvr_max_pct],
    ["business.abn_months",cell.abn_min_months,cell.abn_max_months],
    ["business.gst_months",cell.gst_min_months,cell.gst_max_months],
    ["asset.gvm_tonnes",undefined,cell.gvm_max_tonnes],
  ]) if (!bound(field,low,high)) return {fit:false};
  for (const [field,expected] of [
    ["application.rate_type",cell.rate_type],["asset.condition",cell.asset_condition],
    ["application.sale_type",cell.sale_type],
    ["business.doc_level",cell.doc_level],["application.security",cell.security],
    ["business.property_backed",cell.asset_backed],
  ]) {
    if (expected == null) continue;
    if (facts[field] == null) unresolved = true;
    else if (field === "asset.condition" && expected === "new_or_demo"
      ? !["new","demo"].includes(facts[field]) : facts[field] !== expected) return {fit:false};
  }
  if (cell.asset_types) {
    if (facts["asset.type"] == null) unresolved = true;
    else if (!cell.asset_types.includes(facts["asset.type"])) return {fit:false};
  }
  if (cell.tier_id) {
    if (row.tier == null || row.state !== "policy_fit" || row.missingFacts?.length) unresolved = true;
    else if (row.tier !== cell.tier_id) return {fit:false};
  }
  if (cell.tier_ids && row.state === "policy_fit" && !cell.tier_ids.includes(row.tier)) return {fit:false};
  if (cell.entity_types && facts["business.entity_type"] != null &&
      !cell.entity_types.includes(facts["business.entity_type"])) return {fit:false};
  if (cell.security && row.security && cell.security !== row.security) return {fit:false};
  const equipmentClass = facts["application.product"]?.startsWith("commercial.equipment.")
    ? facts["application.product"].split(".").at(-1) : null;
  if (cell.asset_class && equipmentClass && cell.asset_class !== equipmentClass) return {fit:false};
  if (cell.gvm_min_tonnes != null && finite(facts["asset.gvm_tonnes"]) &&
      facts["asset.gvm_tonnes"] <= cell.gvm_min_tonnes) return {fit:false};
  if (cell.when) {
    if (varsOf(cell.when).some(field => facts[field] == null)) unresolved = true;
    else if (!logic.apply(cell.when,nest(facts))) return {fit:false};
  }
  return {fit:true,unresolved};
}

export function lenderRepaymentEstimate(row, facts) {
  const record = products.get(row.productId);
  if (!record || row.state === "outside_policy" || row.policyUpdateReviewRequired) return {status:"quote_required"};
  const {product,doc} = record;
  const pricing = product.pricing ?? {};
  if (pricing.method === "quote_tool_only" || ["simple_annual","flat"].includes(pricing.rate_convention) ||
      !["consumer_loan","chattel_mortgage"].includes(product.finance_structure)) return {status:"quote_required"};
  const amount=facts["application.loan_amount"],months=facts["application.term_months"];
  const balloonPct=facts["application.balloon_pct"];
  if (!finite(amount) || amount <= 0 || !Number.isInteger(months) || months <= 0) return {status:"enter_amount_term"};
  if (balloonPct != null && (!finite(balloonPct) || balloonPct<0 || balloonPct>100)) return {status:"check_balloon"};
  if (product.loan?.term?.min_months != null && months < product.loan.term.min_months ||
      product.loan?.term?.max_months != null && months > product.loan.term.max_months ||
      product.loan?.amount?.min != null && amount < product.loan.amount.min ||
      product.loan?.amount?.max != null && amount > product.loan.amount.max) return {status:"outside_structure"};
  const exact = row.pricingStatus === "matched_rate_grid" &&
    finite(row.pricing?.indicativeAnnualRate) && !row.pricing?.includesImputedFees;
  const candidates=(pricing.rate_cells??[]).map(cell=>({cell,...cellFit(cell,facts,row)})).filter(cell=>cell.fit);
  const values=exact?[row.pricing.indicativeAnnualRate]:candidates.flatMap(({cell})=>[cell.rate,cell.rate_min,cell.rate_max]).filter(finite);
  if (!values.length) return {status:"quote_required"};
  const low=Math.min(...values),high=Math.max(...values);
  if (low<0 || high>100) return {status:"quote_required"};
  const balloon=amount*(balloonPct??0)/100;
  const monthlyLow=monthlyRepayment({amount,months,rate:low,balloon});
  const monthlyHigh=monthlyRepayment({amount,months,rate:high,balloon});
  if (monthlyLow == null || monthlyHigh == null) return {status:"check_structure"};
  return {status:exact?"profile_estimate":"chart_illustration",rateLow:low,rateHigh:high,
    monthlyLow,monthlyHigh,amount,months,balloon,
    assumedNoBalloon:balloonPct==null,
    referenceDate:doc.version.effective_from,policyVersion:doc.version.policy_version_id,
    feesExcluded:true,missing:exact?[]:[...new Set([...(row.missingFacts??[]),...(row.missingPricingFacts??[])])]};
}
