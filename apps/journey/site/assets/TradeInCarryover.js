function carryRecord(groups, category, enabled, fields = {}) {
  const group = groups?.[category] ?? { nextId: 1, items: {} };
  const items = { ...group.items };
  const existing = Object.keys(items).find(id => items[id]?.source === "trade-in");
  if (!enabled && existing === undefined) return null;
  let nextId = group.nextId ?? 1;
  if (enabled) {
    while (Object.hasOwn(items, nextId)) nextId++;
    const id = existing ?? String(nextId++);
    items[id] = { ...items[id], ...fields, source: "trade-in" };
  } else {
    delete items[existing];
  }
  return { ...group, nextId, items };
}

export function reconcileTradeIn(state) {
  const vehicle = state.tradeInVehicle;
  const financed = state.tradeIn === true && state.tradeInFinance === true;
  const oldDebt = Object.values(state.liabilitiesData?.vehicle?.items ?? {}).find(item => item.source === "trade-in");
  const oldAsset = Object.values(state.assetsData?.vehicles?.items ?? {}).find(item => item.source === "trade-in");
  const migrate = oldDebt ? {
    lender: oldAsset?.lender || oldDebt.lender,
    originalAmount: oldAsset?.originalAmount || oldDebt.amountBorrowed,
    currentBalance: oldAsset?.currentBalance || oldDebt.currentBalance,
    monthlyRepayment: oldAsset?.monthlyRepayment || oldDebt.monthlyRepayments,
    interestRate: oldAsset?.interestRate || oldDebt.interestRate,
  } : {};
  const asset = carryRecord(state.assetsData, "vehicles", state.tradeIn === true, {
    description: [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(" ") || "Trade-in vehicle",
    ...migrate,
    financeEnabled: financed,
    loanType: "P&I",
  });
  const debt = carryRecord(state.liabilitiesData, "vehicle", false);
  if (!asset && !debt) return state;
  return {
    ...state,
    ...(asset && {
      assetsData: { ...state.assetsData, vehicles: asset },
      assets: { ...state.assets, vehicles: !!Object.keys(asset.items).length },
      noAssets: Object.keys(asset.items).length ? false : state.noAssets,
    }),
    ...(debt && {
      liabilitiesData: { ...state.liabilitiesData, vehicle: debt },
      liabilities: { ...state.liabilities, vehicle: !!Object.keys(debt.items).length },
      noLiabilities: financed ? false : state.noLiabilities,
    }),
  };
}

export function financedAssets(state) {
  return Object.entries(state.assetsData ?? {}).flatMap(([category, group]) =>
    state.assets?.[category] ? Object.entries(group.items ?? {}).filter(([, item]) => item.financeEnabled).map(([id, item]) => ({ id: `${category}-${id}`, ...item, category })) : []);
}
