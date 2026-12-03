export const prospaPrograms = [
  {id:"prospa_line_of_credit",name:"Prospa Business Line of Credit",amount:[2000,500000],tradingMonths:24,turnover:72000,statementMonths:12,
    term:null,fee:"$0 origination; 0.046% weekly service fee. Confirm fee calculation basis.",commission:"3%",
    requirements:["Property ownership above $100,000","Business asset security above $150,000","Second mortgage or caveat above $200,000"],pages:[2,3]},
  {id:"prospa_small_business",name:"Prospa Small Business Loan",amount:[5000,500000],tradingMonths:6,turnover:72000,statementMonths:6,
    term:[3,60],fee:"Guide conflicts: overview 3.5–3.99%; detailed page 3–3.99%. Current quote required.",commission:"4%",
    requirements:["Property ownership and business asset security above $150,000","Property security may be required above $300,000","Six-month trading boundary differs between overview and detail; confirm at exactly six months"],pages:[2,4]},
  {id:"prospa_loan_plus",name:"Prospa Business Loan Plus",amount:[500000,1000000],tradingMonths:36,turnover:2000000,statementMonths:12,
    term:[12,60],fee:"Guide conflicts: overview 2–3.49%; detailed page origination in line with broker commission, max 3%. Current quote required.",commission:"2–3%",
    requirements:["Property security required","Financial statements and ATO portals","Three-year trading boundary differs between overview and detail; confirm at exactly three years"],pages:[2,5]},
];

export function reviewProspa(facts){
  if(facts["application.product"]!=="commercial.unsecured")return [];
  return prospaPrograms.map(program=>{
    const missing=[],failed=[];
    for(const [field,low,high]of [
      ["application.loan_amount",...program.amount],
      ["business.trading_months",program.tradingMonths,Infinity],
      ["business.annual_turnover",program.turnover,Infinity],
      ...(program.term?[["application.term_months",...program.term]]:[])
    ]){
      if(facts[field]==null)missing.push(field);
      else if(facts[field]<low||facts[field]>high)failed.push(field);
    }
    return {id:program.id,lenderId:"prospa",lender:"Prospa",product:program.name,state:failed.length?"outside_policy":"refer",
      missing,repayment:{status:"quote_required"},requirements:program.requirements,
      feeNote:program.fee,source:"Product Guild- prospa.pdf",sourcePages:program.pages,
      sourceStatus:"Undated uploaded guide; scope, rates and fee conflicts require lender confirmation",
      securityReviewRequired:true};
  });
}
