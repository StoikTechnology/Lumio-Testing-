import { monthlyRepayment } from "./LenderRepaymentEstimate.js";

const number = value => typeof value === "number" && Number.isFinite(value);
const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function priceCustomerOffer(offer, scenario, asOf) {
  const pending = [];
  if (offer.policyFit !== true || offer.affordabilityVerified !== true || offer.suitabilityVerified !== true)
    pending.push("Policy, affordability and suitability confirmation required");
  if (!validDate(offer.validFrom) || !validDate(offer.validThrough) || offer.validFrom > asOf || offer.validThrough < asOf)
    pending.push("Current pricing validity required");
  if (!["confirmed_quote","validated_prediction"].includes(offer.pricingBasis) ||
      !offer.quoteReference || (offer.pricingBasis === "validated_prediction" && !offer.pricingModelVersion))
    pending.push("Verified quote or validated pricing model required");
  if (!offer.lenderId || !offer.productId || offer.amount !== scenario.amount ||
      offer.months !== scenario.months || offer.balloon !== scenario.balloon ||
      offer.financeStructure !== scenario.financeStructure)
    pending.push("Comparable loan structure required");
  if (!number(offer.rate) || offer.rate < 0 || offer.rate > 100 ||
      offer.feesComplete !== true || !Array.isArray(offer.fees) ||
      offer.fees.some(fee=>!number(fee.amount)||fee.amount<0||!["financed","upfront","monthly"].includes(fee.timing)))
    pending.push("Single interest rate and complete fees required");
  if (pending.length) return { ...offer,rankable:false,pending };
  const feeTotal = timing => offer.fees.filter(fee=>fee.timing===timing).reduce((sum,fee)=>sum+fee.amount,0);
  const financedFees=feeTotal("financed"),upfrontFees=feeTotal("upfront"),monthlyFees=feeTotal("monthly");
  const repayment=monthlyRepayment({amount:scenario.amount+financedFees,months:scenario.months,rate:offer.rate,balloon:scenario.balloon});
  if (repayment==null || scenario.amount<=upfrontFees) return {...offer,rankable:false,pending:["Invalid cash-flow structure"]};
  const monthlyOutflow=repayment+monthlyFees;
  const totalPaid=monthlyOutflow*scenario.months+scenario.balloon+upfrontFees;
  const advance=scenario.amount-upfrontFees;
  const pv=rate=>{
    if (rate===0) return monthlyOutflow*scenario.months+scenario.balloon;
    const discount=Math.exp(-scenario.months*Math.log1p(rate));
    return monthlyOutflow*(1-discount)/rate+scenario.balloon*discount;
  };
  let low=0,high=1;
  for(let step=0;step<100;step++){
    const mid=(low+high)/2;
    if(pv(mid)>advance)low=mid;else high=mid;
  }
  const scenarioCostRate=pv(0)<=advance?0:(low+high)*600;
  const approval=offer.approvalProbability;
  const calibratedApproval=number(approval?.value)&&approval.value>=0&&approval.value<=1&&
    approval.calibrated===true&&Boolean(approval.modelVersion)&&validDate(approval.validThrough)&&approval.validThrough>=asOf;
  return {...offer,rankable:true,pending:[],financedFees,upfrontFees,monthlyFees,monthlyOutflow,totalPaid,
    borrowingCost:totalPaid-scenario.amount,scenarioCostRate,
    approvalValue:calibratedApproval?approval.value:null,approvalStatus:calibratedApproval?"calibrated":"unavailable",
    comparisonRate:number(offer.comparisonRate)&&offer.comparisonRate>=0&&offer.comparisonRateVerified===true&&
      offer.comparisonRateReference?offer.comparisonRate:null};
}

export function rankCustomerOffers(offers,scenario,asOf,minimumApproval=0.8){
  if(!validDate(asOf)||!number(minimumApproval)||minimumApproval<0||minimumApproval>1)throw new Error("Invalid ranking date or approval threshold");
  const rows=offers.map(offer=>priceCustomerOffer(offer,scenario,asOf));
  const eligible=rows.filter(row=>row.rankable).sort((a,b)=>a.borrowingCost-b.borrowingCost||
    a.monthlyOutflow-b.monthlyOutflow||a.rate-b.rate||
    String(a.lenderId).localeCompare(String(b.lenderId))||String(a.productId).localeCompare(String(b.productId)));
  const mark=(field)=>eligible.length?Math.min(...eligible.map(row=>row[field])):null;
  const minima={borrowingCost:mark("borrowingCost"),monthlyOutflow:mark("monthlyOutflow"),rate:mark("rate")};
  const comparisonBenchmarks=new Set(eligible.filter(row=>row.comparisonRate!==null).map(row=>JSON.stringify(row.comparisonRateReference)));
  const comparisonRows=comparisonBenchmarks.size===1?eligible.filter(row=>row.comparisonRate!==null):[];
  const minComparison=comparisonRows.length?Math.min(...comparisonRows.map(row=>row.comparisonRate)):null;
  for(const row of eligible)row.badges=[
    ...(row.borrowingCost===minima.borrowingCost?["Lowest total cost"]:[]),
    ...(row.monthlyOutflow===minima.monthlyOutflow?["Lowest repayment"]:[]),
    ...(row.rate===minima.rate?["Lowest interest rate"]:[]),
    ...(row.comparisonRate!==null&&row.comparisonRate===minComparison?["Lowest supplied comparison rate"]:[]),
  ];
  const distinct=new Set();
  const shortlist=eligible.filter(row=>{
    if(distinct.has(row.lenderId))return false;
    distinct.add(row.lenderId);return true;
  }).slice(0,3);
  const recommended=eligible.find(row=>row.approvalValue!==null&&row.approvalValue>=minimumApproval)??null;
  return {rows,eligible,shortlist,recommended,
    rankingBasis:"Lowest borrowing cost on the same verified structure; commission excluded",
    approvalThreshold:minimumApproval};
}
