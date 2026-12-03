const present = value => value !== undefined && value !== null;

export const commercialDepositPolicy = Object.freeze({ nonOwnerDepositPct: 20 });

export function reviewStructure(facts, leaf, depositPolicy = commercialDepositPolicy) {
  const amount = facts['application.loan_amount'];
  const term = facts['application.term_months'];
  const deposit = facts['application.deposit_amount'];
  const price = facts['asset.purchase_price'];
  const value = facts['asset.value'];
  const secured = leaf.security === 'secured';
  const commercial = leaf.regime === 'commercial';
  const channel = facts['application.sale_type'];
  const assetPurchase = secured && ['dealer', 'private'].includes(channel);
  const owner = facts['business.director_homeowner'];
  const gstMonths = facts['business.gst_months'];
  const gstRegistered = facts['business.gst_registered'] ?? (gstMonths > 0 ? true : null);
  const securityValue = assetPurchase && present(price) && present(value) ? Math.min(price, value) : value;
  const depositBase = price;
  const netLvrPct = secured && securityValue > 0 && present(amount) ? 100 * amount / securityValue : null;
  const financed = facts['application.net_amount_financed'];
  const grossLvrPct = secured && securityValue > 0 && present(financed) ? 100 * financed / securityValue : null;
  const depositPct = depositBase > 0 && present(deposit) ? 100 * deposit / depositBase : null;
  const issues = [];
  if (assetPurchase && present(price) && present(deposit) && deposit > price) issues.push('Deposit exceeds purchase price');
  if (assetPurchase && present(price) && present(deposit) && present(amount) && Math.abs(amount + deposit - price) > 0.01) {
    issues.push('Reconcile amount plus deposit against purchase price and any trade-in, equity or other funding');
  }
  if (commercial && gstRegistered === false && gstMonths > 0) issues.push('GST registration status conflicts with GST registration age');
  const minPct = depositPolicy.nonOwnerDepositPct;
  const required = commercial && assetPurchase && owner === false && minPct > 0;
  const minimum = required && depositBase > 0 ? depositBase * minPct / 100 : null;
  const shortfall = minimum !== null && present(deposit) ? Math.max(0, minimum - deposit) : null;
  const depositStatus = !commercial || !secured || minPct === 0 ? 'not_applicable'
    : !channel ? 'needs_purchase_channel'
    : !assetPurchase ? 'not_applicable'
    : !present(owner) ? 'needs_director_homeownership'
    : !required ? 'not_applicable'
    : shortfall === null ? 'needs_price_or_deposit'
    : shortfall > 0.005 ? 'below_minimum' : 'meets_minimum';
  return {
    amount, termMonths: term, depositAmount: deposit, depositPct, purchasePrice: price,
    assetType: facts['asset.type'], assetAgeYears: facts['asset.age_at_start_years'],
    assetAgeAtEndYears: facts['asset.age_at_end_years'], channel, securityValue,
    netLvrPct, grossLvrPct,
    commercial: commercial ? {
      abnMonths: facts['business.abn_months'], gstRegistered, gstMonths, directorHomeowner: owner,
      propertyBacked: facts['business.property_backed'],
      directorScore: facts['business.director_min_score'],
      additionalDirectorScore: facts['business.additional_director_min_score'],
      depositRule: { basis: 'Stoik commercial secured purchases', minPct, status: depositStatus, minimum, shortfall },
    } : null,
    issues,
  };
}

// Preserve the lender's terminology and route the result through its own encoded rules.
export const documentationOrder = ['no_doc', 'low_doc', 'mid_doc', 'easy_doc', 'full_doc'];

export function evidenceForDocumentation(level, facts) {
  if (level === 'mid_doc' || level === 'easy_doc') {
    return facts['business.bank_statements_months'] > 0 ? 'verify_lender_statement_requirements' : 'confirm_bank_statement_availability';
  }
  if (level === 'full_doc') {
    return facts['business.financial_statements_available'] === true
      ? 'verify_lender_financial_requirements' : 'confirm_financials_or_lender_alternative';
  }
  return 'verify_lender_declarations_and_documents';
}
