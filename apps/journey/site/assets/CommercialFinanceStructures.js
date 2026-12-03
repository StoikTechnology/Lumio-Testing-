export const financeStructures = [
  { id:"chattel_mortgage", icon:"finance-chattel", label:"Chattel mortgage", short:"Own the asset from day one",
    explanation:"You own the asset from day one. The lender uses it as security until you repay the loan. Some contracts include a larger final payment called a balloon payment." },
  { id:"finance_lease", icon:"finance-lease", label:"Finance lease", short:"Use the asset while the lender owns it",
    explanation:"You make lease payments to use the asset while the finance provider owns it. Your agreement tells you what you can do when the lease ends and what amount may still be due." },
  { id:"hire_purchase", icon:"finance-hire", label:"Hire purchase", short:"Work towards ownership",
    explanation:"You use the asset while paying for it in instalments. You usually become the owner after the final payment and once you have met the other terms of the agreement." },
];
export const financeStructureLabel = id => financeStructures.find(option => option.id === id)?.label;
export const needsStructureQuote = state => ["bizvehicle","equipment"].includes(state.loanType)
  && ["finance_lease","hire_purchase"].includes(state.financeStructure);
