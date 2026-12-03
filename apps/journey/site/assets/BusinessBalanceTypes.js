export const businessAssetGroups = [
  { title: "Cash and short-term assets", types: {
    cash: ["Cash in bank", "Landmark"], cashOnHand: ["Cash on hand", "Wallet"],
    receivables: ["Accounts receivable", "Receipt"], inventory: ["Inventory", "Package"],
    prepaid: ["Prepaid expenses", "Calendar"], shortInvestments: ["Short-term investments", "TrendingUp"],
  } },
  { title: "Property and equipment", types: {
    land: ["Land", "MapPin"], buildings: ["Buildings", "Building2"], furniture: ["Office furniture", "Layers"],
    computers: ["Computers and laptops", "Package"], machinery: ["Machinery and equipment", "Factory"],
    vehicles: ["Vehicles", "Truck"], tools: ["Tools", "Wrench"], fixtures: ["Fixtures and fittings", "Layers"],
    supplies: ["Office supplies", "Package"],
  } },
  { title: "Other assets", types: { other: ["Other assets", "Plus"] } },
];

export const businessDebtGroups = [
  { title: "Loans and credit", types: {
    longBank: ["Long-term bank loans", "Landmark"], mortgage: ["Business mortgages", "Building2"],
    vehicle: ["Vehicle finance", "Truck"], shortBank: ["Short-term bank loans", "Calendar"],
    creditcard: ["Business credit card debt", "CreditCard"], equipment: ["Equipment finance", "Factory"],
    overdraft: ["Overdraft or line of credit", "Wallet"], unsecured: ["Unsecured business loan", "Banknote"],
  } },
  { title: "Bills and amounts owed", types: {
    payables: ["Accounts payable", "Receipt"], gst: ["GST payable", "FileText"],
    incomeTax: ["Income tax payable", "FileText"], interest: ["Interest payable", "DollarSign"],
    wages: ["Wages payable", "Users"], ato: ["ATO payment plan", "Calendar"], other: ["Other debt", "Plus"],
  } },
];
export const payableTypes = new Set(["payables","gst","incomeTax","interest","wages"]);
export const assetDescriptions = { receivables: "Money owed by customers", inventory: "Stock and goods for sale", vehicles: "Cars, trucks and vans" };
export const debtDescriptions = { payables: "Money owed to suppliers", wages: "Unpaid employee wages" };
export const namedTypes = groups => Object.assign({}, ...groups.map(group => group.types));
