import { borrowerQuality, compareLenders } from './broker-intelligence.mjs';
import { alexBankBrokerUpdate } from './alex-bank-broker-update.mjs';
import { assessCreditProfile } from './credit-score.mjs';
import { commercialDepositPolicy, reviewStructure, documentationOrder, evidenceForDocumentation } from './loan-structure.mjs';
import { pricingDecision, submissionStatus } from './risk-output.mjs';
import { commercialPolicyReview, reviewCommercialPolicies } from './commercial-policy-review.mjs';
import { moneymePolicyUpdate, reviewMoneymeUpdate } from './moneyme-policy-update.mjs';
import jsonLogic from '../logic.mjs';
import { evaluate, varsOf, bureauScoreFact } from '../tools/engine_core.mjs';

import catalog from '../catalog.mjs';
const {policies,taxonomy,facts,model,enums,logoSources,catalogFingerprint}=catalog;
const leaves = Object.fromEntries(taxonomy.categories.flatMap(category =>
  category.products.map(product => [product.id, { ...product, regime: category.credit_regime, category: category.id }])));

const typed = {
  '/loan/amount': ['application.loan_amount'],
  '/loan/term': ['application.term_months'],
  '/applicant/residency': ['applicant.residency_status'],
  '/applicant/min_age_years': ['applicant.age'],
  '/income/min_gross_annual': ['income.gross_annual'],
  '/security_asset/asset_types_accepted': ['asset.type'],
  '/security_asset/asset_classes': ['asset.type'],
  '/security_asset/max_asset_age_at_end_years': ['asset.age_at_end_years'],
  '/credit/unpaid_defaults': ['credit.unpaid_default_count'],
  '/credit/file_min_age_months': ['credit.file_age_months'],
};
const eligibility = new Set(['decline', 'refer', 'set_tier', 'cap_loan_amount', 'cap_term']);
const known = value => value !== undefined && value !== null;
const pointer = (object, ptr) => ptr.slice(1).split('/').reduce((value, key) => value?.[key], object);

function normalize(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('Expected a flat customer fact object');
  const flat = {};
  for (const [key, value] of Object.entries(profile)) {
    if (key === '$comment' || value === null) continue;
    if (!Object.hasOwn(facts, key)) throw new Error('Unknown customer fact ' + key);
    if (key.startsWith('lender.')) throw new Error('Supply lender-specific facts under lenderFacts, keyed by lender ID');
    if (key === 'business.ato_debt' && typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      flat[key] = value > 0; // Legacy intake supplied the debt balance.
      continue;
    }
    const { type, enum: options = enums[facts[key].enum_ref]?.enum } = facts[key];
    const valid = type === 'array' ? Array.isArray(value)
      : type === 'integer' ? Number.isSafeInteger(value)
      : type === 'number' ? Number.isFinite(value)
      : typeof value === type;
    if (!valid || (options && !options.includes(value))) throw new Error('Invalid customer fact ' + key);
    if (['credit.equifax_comprehensive', 'credit.equifax_consumer_only'].includes(key) && (value < 0 || value > 1200 || !Number.isInteger(value))) {
      throw new Error('Expected an integer score from 0 to 1200 for ' + key);
    }
    if (key.endsWith('_score') && typeof value === 'number' && (!Number.isInteger(value) || value < 0)) {
      throw new Error('Expected a non-negative integer score for ' + key);
    }
    flat[key] = value;
  }
  for (const key of ['application.loan_amount', 'application.term_months']) {
    if (known(flat[key]) && flat[key] <= 0) throw new Error(key + ' must be positive');
  }
  return flat;
}

function evidence(doc, ptr) {
  if (!ptr) return [];
  let items = Object.entries(doc.evidence ?? {})
    .filter(([key]) => key === ptr || key.startsWith(ptr + '/')).flatMap(([, value]) => value);
  while (!items.length && ptr.includes('/', 1)) {
    ptr = ptr.slice(0, ptr.lastIndexOf('/'));
    items = doc.evidence?.[ptr] ?? [];
  }
  return [...new Map(items.map(item => [JSON.stringify(item), item])).values()].slice(0, 3).map(item => {
    const source = doc.sources.find(s => s.doc_id === item.doc_id);
    return { ...item, title: source?.title, file: source?.file_name, confidentiality: source?.confidentiality };
  });
}

function docFacts(level) {
  return [
    ...(level.min_abn_months != null ? ['business.abn_months'] : []),
    ...(level.min_gst_months ? ['business.gst_months'] : []),
    ...(level.min_director_score != null ? ['business.director_min_score'] : []),
  ];
}

function missingEligibility(product, flat, input, leaf) {
  const reads = new Set(['application.loan_amount', 'application.term_months']);
  if (leaf.security === 'secured') reads.add('asset.type');
  if (product.applicant?.entity_types?.length) reads.add('business.entity_type');
  if (product.loan?.sale_types_accepted?.length) reads.add('application.sale_type');
  if (leaf.gvm_min_tonnes != null || leaf.gvm_max_tonnes != null) reads.add('asset.gvm_tonnes');
  for (const [ptr, fields] of Object.entries(typed)) {
    if (known(pointer(product, ptr))) fields.forEach(field => reads.add(field));
  }
  const gvm = flat['asset.gvm_tonnes'];
  const assetClasses = product.security_asset?.asset_classes?.filter(c => c.asset_types?.includes(flat['asset.type'])) ?? [];
  if (assetClasses.length > 1 && assetClasses.some(c => c.gvm_min_tonnes != null || c.gvm_max_tonnes != null)) reads.add('asset.gvm_tonnes');
  const assetClass = assetClasses.find(c => (c.gvm_max_tonnes == null || gvm <= c.gvm_max_tonnes) &&
    (c.gvm_min_tonnes == null || gvm > c.gvm_min_tonnes));
  if (assetClass?.max_age_at_end_years != null) reads.add('asset.age_at_end_years');
  if (product.credit_regime === 'consumer') {
    if (product.employment?.types) {
      reads.add('employment.type');
      const employment = product.employment.types.find(e => e.type === flat['employment.type']);
      if (employment?.min_months != null) reads.add('employment.months_in_role');
    }
  }
  for (const score of product.credit?.scores ?? []) {
    const field = bureauScoreFact(score);
    if (field && score.min != null && !score.scope && score.stage !== 'broker_pre_submission') reads.add(field);
  }
  if (product.commercial?.doc_levels) {
    reads.add('business.doc_level');
    const amount = flat['application.loan_amount'];
    const levels = product.commercial.doc_levels.filter(level => level.level === flat['business.doc_level']);
    const level = levels.find(d => (d.exposure_min ?? 0) <= amount && amount <= (d.exposure_max ?? Infinity)) ?? levels[0];
    if (level) {
      docFacts(level).forEach(field => reads.add(field));
      if (level.min_additional_director_score != null) {
        reads.add('business.director_count');
        if (flat['business.director_count'] > 1) reads.add('business.additional_director_min_score');
      }
      if (product.product_id === 'dynamoney_commercial_asset') reads.add('business.property_backed');
    }
  }
  for (const rule of product.rules ?? []) {
    if (rule.rule_id === 'FM-CASUAL-CONTINUITY' && flat['employment.type'] !== 'casual') continue;
    if (eligibility.has(rule.effect.type)) varsOf(rule.when).forEach(field => reads.add(field));
  }
  reads.delete('lender.tier'); // The engine resolves tier per product.
  const missing = [...reads].filter(field => !known(flat[field]) &&
    !(field.startsWith('lender.') && Object.hasOwn(input, field)));
  if (reads.has('business.director_min_score') && !known(input['business.director_min_score'])) missing.push('business.director_min_score');
  for (const field of reads) {
    if (field.startsWith('servicing.') && !known(input[field])) {
      missing.push(field);
    }
    if (field.startsWith('income.net_') && flat.$net_income_estimated) missing.push(field);
  }
  return [...new Set(missing)].sort();
}

function supplementalChecks(product, flat) {
  const conflicts = [], manual = [];
  const add = (code, ptr, text) => conflicts.push({ code, ptr, text });
  const saleType = flat['application.sale_type'] === 'mid_term_refinance' ? 'refinance' : flat['application.sale_type'];
  if (saleType && product.loan?.sale_types_accepted && !product.loan.sale_types_accepted.includes(saleType)) {
    add('SALE_TYPE_NOT_LISTED', '/loan/sale_types_accepted', 'The requested sale type is outside the listed sale types.');
  }
  const entity = flat['business.entity_type'];
  if (entity && product.applicant?.entity_types && !product.applicant.entity_types.includes(entity)) {
    add('ENTITY_TYPE_NOT_LISTED', '/applicant/entity_types', 'The applicant entity is outside the listed entity types.');
  }
  const levels = product.commercial?.doc_levels ?? [];
  const amount = flat['application.loan_amount'];
  const candidates = levels.map((level, index) => ({ level, index })).filter(({ level }) => level.level === flat['business.doc_level']);
  const selected = candidates.find(({ level }) => (level.exposure_min ?? 0) <= amount && amount <= (level.exposure_max ?? Infinity)) ?? candidates[0];
  if (!selected) return { conflicts, manual };
  const { level, index } = selected;
  const ptr = '/commercial/doc_levels/' + index;
  if (flat['business.director_count'] > 1 && flat['business.additional_director_min_score'] < level.min_additional_director_score) {
    add('ADDITIONAL_DIRECTOR_SCORE_BELOW_MIN', ptr, 'An additional director is below the score required for this documentation level.');
  }
  if (!level.max_amount_by_asset_class?.length) return { conflicts, manual };
  if (product.product_id !== 'dynamoney_commercial_asset') {
    manual.push({ code: 'VERIFY_ASSET_CLASS_AMOUNT_LIMIT', ptr, text: 'Confirm the applicable asset class and loan limit against the policy table.' });
    return { conflicts, manual };
  }
  const gvm = flat['asset.gvm_tonnes'], type = flat['asset.type'];
  const classes = product.security_asset.asset_classes.filter(c => c.asset_types.includes(type));
  const assetClass = classes.length === 1 ? classes[0] : classes.find(c =>
    (c.gvm_min_tonnes == null || gvm > c.gvm_min_tonnes) && (c.gvm_max_tonnes == null || gvm <= c.gvm_max_tonnes));
  const group = assetClass && (/^tier_[12]/.test(assetClass.class_id) ? 'tier_1_2' : 'tier_3_4');
  const cap = level.max_amount_by_asset_class.find(row => row.asset_class === group && row.property_backed === flat['business.property_backed']);
  if (!cap) manual.push({ code: 'VERIFY_ASSET_CLASS_AMOUNT_LIMIT', ptr, text: 'Confirm the applicable asset class and property backing against the policy table.' });
  else if (amount > cap.max) add('ABOVE_ASSET_CLASS_AMOUNT_LIMIT', ptr, 'The requested amount exceeds the ' + cap.max + ' AUD limit for this asset and property backing.');
  return { conflicts, manual };
}

function assessProduct(result, doc, flat, input, leaf) {
  const product = doc.products[result.productIndex];
  const base = '/products/' + result.productIndex;
  const missing = missingEligibility(product, flat, input, leaf);
  const explain = reason => ({ ...reason, evidence: evidence(doc, reason.ptr) });
  const { conflicts, manual } = supplementalChecks(product, flat);
  const brokerUpdate = doc.lender.lender_id === 'alex_bank' && doc.version.status === 'draft'
    ? alexBankBrokerUpdate(product.product_id, flat) : null;
  const checks = [...result.knock, ...conflicts.map(reason => ({ ...reason, ptr: base + reason.ptr }))].map(explain);
  const refers = [...result.refer, ...manual.map(reason => ({ ...reason, ptr: base + reason.ptr }))].map(explain);
  if (brokerUpdate) {
    checks.push(...brokerUpdate.conflicts);
    refers.push(...brokerUpdate.referrals);
  }
  const scoreRequirements = (product.credit?.scores ?? []).map(criterion => {
    const fact = bureauScoreFact(criterion);
    const value = fact ? input[fact] ?? null : null;
    return { bureau: criterion.bureau, model: criterion.score_type, fact, minimum: criterion.min ?? null,
      stage: criterion.stage ?? null, scope: criterion.scope ?? null, value,
      status: criterion.scope || criterion.stage === 'broker_pre_submission' || !fact ? 'review_context'
        : criterion.min == null ? 'no_minimum'
        : value === null ? 'missing_score' : value < criterion.min ? 'below_minimum' : 'meets_minimum' };
  });
  for (const [index, requirement] of scoreRequirements.entries()) {
    if (requirement.status !== 'review_context' || requirement.minimum == null ||
        requirement.stage === 'broker_pre_submission') continue;
    refers.push(explain({code:'VERIFY_SCOPED_SCORE_REQUIREMENT',
      text:'Confirm applicability and the lender-required score for ' + (requirement.scope ?? requirement.model),
      ptr:base + '/credit/scores/' + index}));
  }
  const state = missing.length ? 'needs_information' : checks.length ? 'outside_policy' : refers.length ? 'refer' : 'policy_fit';
  const missingPricingFacts = [...new Set((product.rules ?? [])
    .filter(rule => rule.effect.type === 'rate_adjustment').flatMap(rule => varsOf(rule.when))
    .filter(fact => (fact.startsWith('credit.') || fact === 'asset.is_battery_electric' || fact === 'asset.is_green' || fact === 'asset.powertrain') && !known(flat[fact])))];
  const pricingStatus = state === 'policy_fit' && missingPricingFacts.length ? 'needs_information' : pricingDecision(result, state);
  const publishedBaseRange = pricingStatus === 'published_range_only' &&
    Number.isFinite(result.cell?.rate_min) && Number.isFinite(result.cell?.rate_max)
    ? [result.cell.rate_min, result.cell.rate_max] : null;
  const pricing = pricingStatus === 'matched_rate_grid' ? {
    indicativeAnnualRate: result.pred.rate, interval: [result.pred.low, result.pred.high],
    modelledAnnualCostRate: result.pred.apr, includesImputedFees: !result.pred.fees.known,
    brokerFee: null, pricingAdjustments: result.adj.map(explain),
    pricingAssumptions: result.rem?.notes ?? [],
    method: result.pred.mode, basis: result.pred.basis, evidence: evidence(doc, result.cellPtr),
  } : null;
  return {
    lenderId: doc.lender.lender_id, lender: result.lender, logoAsset: logoSources[doc.lender.lender_id]?.file, productId: result.productId, product: result.product,
    policyVersion: result.version.policy_version_id, policyStatus: result.status,
    effectiveFrom: result.version.effective_from, effectiveTo: result.version.effective_to,
    segment: result.tierSegment ?? result.segment, tier: result.tier,
    financeStructure: product.finance_structure, security: leaf.security ?? product.security,
    assetType: flat['asset.type'] ?? null, powertrain: flat['asset.powertrain'] ?? null,
    state, missingFacts: missing, scoreRequirements, missingPricingFacts, brokerUpdate,
    tierEvidence: evidence(doc, result.tierRule?.ptr),
    policyChecks: { provisional: missing.length > 0, conflicts: checks, referrals: refers, pending: result.pending.map(explain) },
    pricing,
    pricingStatus,
    publishedBaseRange,
    approvalProbability: { value: null, status: state === 'policy_fit' ? 'uncalibrated' : state },
    triggeredDocuments: result.docs.map(explain),
    policyDocumentChecklist: (product.documents ?? []).map((document, i) => ({
      ...document, submissionStatus: submissionStatus(document, flat, result.tier), evidence: evidence(doc, base + '/documents/' + i),
    })),
    sources: doc.sources.map(({ doc_id, title, file_name, document_date, confidentiality, sha256 }) =>
      ({ doc_id, title, file_name, document_date, confidentiality, sha256 })),
  };
}

function normalizeLenderFacts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected lenderFacts keyed by lender ID');
  for (const [id, fields] of Object.entries(input)) {
    if (!policies.some(doc => doc.lender.lender_id === id) || !fields || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new Error('Invalid lenderFacts entry ' + id);
    }
    for (const [field, value] of Object.entries(fields)) {
      if (id === 'alex_bank' && field === 'lender.first_time_borrower' && (typeof value === 'boolean' || value === null)) continue;
      if (!['lender.existing_product_months', 'lender.days_since_decline_by_group'].includes(field) ||
          (value !== null && (!Number.isSafeInteger(value) || value < 0))) throw new Error('Invalid lender-specific fact ' + field);
    }
  }
  return input;
}

export function match({ customer, lenderFacts = {}, verifiedTerms = [], mode = 'published', asOf = new Date().toISOString().slice(0, 10) }) {
  if (!['published', 'broker_review'].includes(mode)) throw new Error('Unknown matching mode');
  const now = new Date(asOf + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(now.getTime()) || now.toISOString().slice(0, 10) !== asOf) {
    throw new Error('asOf must be a valid YYYY-MM-DD date');
  }
  const flat = normalize(customer);
  for (const key of ['asset.purchase_price', 'asset.value', 'application.net_amount_financed']) {
    if (known(flat[key]) && flat[key] <= 0) throw new Error(key + ' must be positive');
  }
  for (const key of ['application.deposit_amount', 'business.abn_months', 'business.gst_months', 'business.bank_statements_months']) {
    if (known(flat[key]) && flat[key] < 0) throw new Error(key + ' must be non-negative');
  }
  if (known(flat['asset.build_year']) && (flat['asset.build_year'] < 1900 || flat['asset.build_year'] > now.getUTCFullYear())) {
    throw new Error('asset.build_year must be between 1900 and the assessment year');
  }
  if (flat['business.gst_registered'] === false && !known(flat['business.gst_months'])) flat['business.gst_months'] = 0;
  const scoped = normalizeLenderFacts(lenderFacts);
  const leaf = Object.hasOwn(leaves, flat['application.product']) ? leaves[flat['application.product']] : null;
  if (!leaf) throw new Error('Select a product from schema/product-taxonomy.json');
  for (const [key, value] of Object.entries({ ...leaf.sets_facts, 'application.credit_regime': leaf.regime })) {
    if (key === "application.purposes") continue; // Taxonomy supplies a default purpose.
    if (known(value) && known(flat[key]) && JSON.stringify(flat[key]) !== JSON.stringify(value)) throw new Error('Product conflicts with ' + key);
  }
  const route = policies.filter(doc => doc.products.some(product => product.offers.includes(leaf.id)));
  const requestedStructure = flat['application.finance_structure'];
  const structureRoute = route.filter(doc => doc.products.some(product => product.offers.includes(leaf.id) &&
    (!requestedStructure || requestedStructure === 'no_preference' || product.finance_structure === requestedStructure)));
  const current = structureRoute.filter(({ version }) => version.effective_from <= asOf &&
    (!version.effective_to || version.effective_to >= asOf) && version.status !== 'retired');
  const active = current.filter(doc => doc.version.status === 'published' || mode === 'broker_review');
  const context = { leaf, leaves, model, jsonLogic, now, pendingOnMissing: true };
  const baseline = evaluate({ ...context, flat, policies: [] });
  const stop = baseline.stop;
  const loanStructure = reviewStructure(baseline.flat, leaf, commercialDepositPolicy);
  const depositStatus = loanStructure.commercial?.depositRule.status;
  const commercialReviewRequired = loanStructure.issues.length > 0 ||
    (depositStatus && !['meets_minimum', 'not_applicable'].includes(depositStatus));
  const matches = stop ? [] : active.flatMap(doc => {
    const input = { ...flat, ...scoped[doc.lender.lender_id] };
    const result = evaluate({ ...context, flat: input, policies: [doc] });
    const assess = (row, evaluated, supplied) => assessProduct(row, doc, evaluated.flat, supplied, leaf);
    const rows = result.results.map(row => assess(row, result, input));
    if (leaf.regime !== 'commercial') return rows;
    const assessments = new Map();
    const evaluateLevel = level => {
      if (!assessments.has(level)) {
        const supplied = { ...input, 'business.doc_level': level };
        const evaluated = evaluate({ ...context, flat: supplied, policies: [doc] });
        assessments.set(level, evaluated.results.map(row => assess(row, evaluated, supplied)));
      }
      return assessments.get(level);
    };
    return rows.map((row, index) => {
      const offered = doc.products[result.results[index].productIndex].commercial?.doc_levels ?? [];
      const options = documentationOrder.filter(level => offered.some(item => item.level === level)).map(level => {
        const assessment = evaluateLevel(level)[index];
        return { level, state: assessment.state, missingFacts: assessment.missingFacts,
          conflicts: assessment.policyChecks.conflicts, referrals: assessment.policyChecks.referrals,
          evidenceStatus: evidenceForDocumentation(level, flat) };
      });
      const predicted = commercialReviewRequired ? null : options.find(option => option.state === 'policy_fit')?.level ?? null;
      return { ...row, documentation: { requested: flat['business.doc_level'] ?? null,
        predicted, options }, structureReviewRequired: Boolean(commercialReviewRequired) };
    });
  });
  const moneymeUpdates = mode === 'broker_review' && !stop
    ? reviewMoneymeUpdate({ facts: baseline.flat, route: leaf.id, asOf }) : [];
  if (asOf >= moneymePolicyUpdate.available_from) {
    for (const row of matches.filter(row => row.lenderId === 'moneyme')) {
      if (row.state === 'policy_fit') row.state = 'refer';
      row.policyUpdateReviewRequired = true;
      row.policyUpdateVersion = moneymePolicyUpdate.version;
    }
  }
  if (leaf.regime === 'commercial' && flat['business.director_score_source'] === 'self_reported_equifax_director') {
    for (const row of matches) {
      row.directorScoreEvidence = {source:'self_reported',verified:false,lowestScore:flat['business.director_min_score']??null};
      if (row.state === 'policy_fit') row.state = 'refer';
      row.pricing = null;
      row.pricingStatus = 'director_score_verification_required';
      row.approvalProbability = {value:null,status:'director_score_verification_required'};
    }
  }
  const anikaRisk = assessCreditProfile(baseline.flat, {
    regime: leaf.regime, secured: leaf.security === 'secured',
    securityValue: loanStructure.securityValue, structureReview: Boolean(stop || commercialReviewRequired),
  });
  const universalBorrowerQuality = borrowerQuality(baseline.flat, anikaRisk, loanStructure, leaf.security === 'secured');
  const balloonPct = flat['application.balloon_pct'];
  const comparison = compareLenders(matches, verifiedTerms, {
    affordability: universalBorrowerQuality.affordability, application: anikaRisk.application,
    amount: loanStructure.amount, months: loanStructure.termMonths,
    balloon: Number.isFinite(balloonPct) && Number.isFinite(loanStructure.amount)
      ? balloonPct * loanStructure.amount / 100 : null, regime: leaf.regime, mode, asOf,
  });
  return {
    asOf, mode, product: leaf.id, requestedStructure: requestedStructure ?? null, loanStructure, anikaRisk, universalBorrowerQuality,
    lenderComparison: comparison.rows,
    ...(mode === 'broker_review' && !stop ? { commercialPolicyReviews: reviewCommercialPolicies({ facts: baseline.flat, route: leaf.id, asOf }) } : {}),
    ...(mode === 'broker_review' ? { moneymePolicyReviews: moneymeUpdates } : {}),
    catalogFingerprint,
    coverage: { lenders: policies.length, products: policies.reduce((count, doc) => count + doc.products.length, 0),
      lendersOfferingProduct: route.length, lendersOfferingStructure: structureRoute.length, effectivePolicies: current.length,
      effectivePublishedPolicies: current.filter(doc => doc.version.status === 'published').length },
    profileReview: Object.fromEntries(Object.entries({
      creditScore: ['credit.equifax_comprehensive', 'credit.equifax_consumer_only', 'credit.illion_score', 'credit.experian_score', 'business.director_min_score'],
      creditActivity: ['credit.enquiries_30d', 'credit.enquiries_6m', 'credit.file_age_months', 'credit.current_arrears', 'credit.max_rhi_12m', 'credit.paid_default_count', 'credit.unpaid_default_count'],
      employment: ['employment.type', 'employment.months_in_role', 'employment.on_probation', 'business.trading_months', 'business.abn_months'],
      residenceAndVisa: ['applicant.living_situation', 'applicant.residency_status', 'applicant.visa_subclass', 'applicant.visa_expiry'],
      income: ['income.gross_annual', 'income.net_monthly', 'income.net_weekly', 'income.other_sources', 'business.annual_turnover'],
      livingExpenses: ['expenses.declared_monthly', 'expenses.observed_monthly', 'expenses.housing_monthly'],
      assetsAndLiabilities: ['asset.value', 'asset.type', 'asset.lvr_pct', 'applicant.is_property_owner', 'business.property_backed', 'liabilities.list'],
      bankConduct: ['bank.dishonours_90d', 'bank.gambling_pct_net_monthly', 'bank.cash_withdrawal_pct_net_monthly', 'bank.salary_advance_90d', 'bank.collections_payments'],
    }).map(([group, fields]) => [group, {
      supplied: fields.filter(field => known(flat[field])),
      unavailable: fields.filter(field => !known(flat[field])),
    }])),
    outcome: stop ? 'product_mismatch' : !route.length ? 'no_policy_coverage' : !structureRoute.length ? 'no_finance_structure_coverage' : !active.length ? 'no_effective_policy_for_mode' : 'evaluated',
    productIssue: stop,
    rankingBasis: 'verified_suitability_and_comparable_confirmed_customer_cost',
    shortlist: comparison.shortlist, matches,
  };
}
