import { priceBrokerScenario } from './broker-pricing.mjs';

const clamp = value => Math.min(1, Math.max(0, value));
const valid = value => Number.isFinite(value) && value >= 0;
const bands = [[900,'A+'],[825,'A'],[750,'B'],[675,'C'],[575,'D'],[450,'E'],[0,'F']];

export function borrowerQuality(facts, risk, structure, secured) {
  const parts = Object.fromEntries(risk.credit.components.map(({key,value}) => [key,value]));
  const exposure = facts['application.net_amount_financed'];
  const debt = facts['anika.verified_total_debt'];
  const gross = facts['anika.verified_annual_gross_income'];
  const use = facts['anika.verified_revolving_utilisation_pct'];
  const headroom = risk.application.stressedHeadroomPct;
  const dti = valid(debt) && gross > 0 && exposure > 0 ? (debt + exposure) / gross : null;
  const inputs = [
    ['bureau_and_repayment',300,parts.bureau === null || parts.creditConduct === null ? null : .7 * parts.bureau + .3 * parts.creditConduct],
    ['income_and_affordability',250,headroom === null ? null : clamp(headroom / 25)],
    ['debt_and_exposure',150,dti === null || !valid(use) ? null : .7 * clamp((8-dti)/6) + .3 * clamp(1-use/100)],
    ['employment_and_stability',120,parts.incomeStability],
    ['loan_characteristics',100,structure.termMonths > 0 && (secured ? valid(structure.grossLvrPct) : exposure > 0 && gross > 0)
      ? .5 * clamp((96-structure.termMonths)/72) + .5 * (secured ? clamp((115-structure.grossLvrPct)/55) : clamp(1 - (exposure/gross)/.6))
      : null],
    ['banking_behaviour',80,parts.bankConduct],
  ];
  const components = inputs.map(([key,weight,value]) => ({
    key, weight, points: Number.isFinite(value) ? weight * value : null,
  }));
  const coveredPoints = components.reduce((sum,c) => sum + (c.points === null ? 0 : c.weight),0);
  const score = coveredPoints >= 750 && components[0].points !== null
    ? Math.round(1000 * components.reduce((sum,c) => sum + (c.points ?? 0),0)/coveredPoints) : null;
  const complete = score !== null && coveredPoints === 1000 && risk.credit.status === 'complete_inputs';
  return {
    version:'ubqs-expert-v1', score, scale:1000, coveredPoints, components, dti,
    grade: complete ? bands.find(([min])=>score>=min)[1] : null,
    status: score === null ? 'insufficient_evidence' : complete ? 'indicative' : 'provisional',
    probabilityOfDefault:null,
    affordability: { stressedHeadroomPct:headroom,
      status:headroom === null ? 'unknown' : headroom < 0 ? 'negative_headroom' : 'verify_product_serviceability' },
  };
}

export function pricingPosition(rate, bounds) {
  if (!Array.isArray(bounds) || bounds.length !== 2) return null;
  const [low, high] = bounds;
  if (![rate, low, high].every(valid) || high <= low || rate < low || rate > high) return null;
  const index = 100 * (rate - low) / (high - low);
  return { index, band: index <= 20 ? 'lowest' : index <= 40 ? 'lower' : index <= 60 ? 'middle' : index <= 80 ? 'upper' : 'highest' };
}

// Terms are host-supplied lender records, outside the model-facing tool schema.
export function compareLenders(matches, terms, context) {
  const { affordability, application, amount, months, balloon, regime, mode, asOf } = context;
  if (!Array.isArray(terms) || terms.some(term => !term || typeof term !== 'object' || Array.isArray(term))) {
    throw new TypeError('verifiedTerms must be an array of lender term records');
  }
  const rows = matches.flatMap(row => {
    const matching = terms.filter(x => x.lenderId === row.lenderId &&
      x.productId === row.productId && x.policyVersion === row.policyVersion);
    return (matching.length ? matching : [null]).map(record => {
      let price = null;
      const reasons = [];
      if (!record) reasons.push('OFFER_TERMS_REQUIRED');
      else if (!['confirmed_offer','validated_prediction'].includes(record.basis) ||
          typeof record.reference !== 'string' || !record.reference.trim()) reasons.push('OFFER_PROVENANCE_REQUIRED');
      else if (typeof record.validThrough !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(record.validThrough) ||
          !Number.isFinite(Date.parse(record.validThrough)) ||
          new Date(record.validThrough).toISOString().slice(0,10) !== record.validThrough ||
          record.validThrough < asOf) reasons.push('OFFER_EXPIRED_OR_INVALID_DATE');
      else if (record.amount !== amount || record.months !== months || record.balloon !== balloon ||
          !Number.isFinite(balloon) || record.schedule !== 'monthly_reducing_balance') reasons.push('OFFER_STRUCTURE_MISMATCH');
      else if (!Array.isArray(record.fees) || record.fees.some(fee => !fee || typeof fee !== 'object')) reasons.push('OFFER_FEE_SCHEDULE_REQUIRED');
      else {
        try {
          const cost = priceBrokerScenario({regime,amount,months,balloon,rate:record.rate,fees:record.fees});
          price = { ...cost, basis:record.basis, reference:record.reference,
            position:pricingPosition(cost.rate,record.applicableRange) };
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          reasons.push('INVALID_OFFER_CASH_FLOWS');
        }
      }
      if (mode !== 'published' || row.policyStatus !== 'published') reasons.push('PUBLISHED_POLICY_REQUIRED');
      if (row.state !== 'policy_fit') reasons.push('POLICY_FIT_REQUIRED');
      if (row.structureReviewRequired) reasons.push('STRUCTURE_REVIEW_REQUIRED');
      if (application.status !== 'indicative') reasons.push('APPLICATION_REVIEW_REQUIRED');
      if (affordability.status !== 'verify_product_serviceability') reasons.push('STRESSED_HEADROOM_REVIEW_REQUIRED');
      if (price && price.basis !== 'confirmed_offer') reasons.push('CONFIRMED_OFFER_REQUIRED');
      if (record && record.suitabilityVerified !== true) reasons.push('SUITABILITY_VERIFICATION_REQUIRED');
      if (record && record.affordabilityVerified !== true) reasons.push('AFFORDABILITY_VERIFICATION_REQUIRED');
      return {lenderId:row.lenderId,productId:row.productId,policyVersion:row.policyVersion,
        policyFit:row.state, approvalProbability:null, confidence:price?.basis ?? 'unverified',
        offerReference:record?.reference ?? null, price, indicativeGridRate:row.pricing?.indicativeAnnualRate ?? null,
        rankable:reasons.length === 0, reasons};
    });
  });
  const ranked = rows.filter(row=>row.rankable).sort((a,b)=>a.price.borrowingCost-b.price.borrowingCost)
    .filter((row,i,all)=>all.findIndex(x=>x.lenderId===row.lenderId)===i).slice(0,3);
  return { rows, shortlist: ranked.map(({lenderId,productId,policyVersion,offerReference},i)=>(
    {lenderId,productId,policyVersion,offerReference,rank:i+1})) };
}
