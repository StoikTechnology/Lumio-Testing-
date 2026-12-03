import { AnikaAvatar } from "./AnikaPresence.js";
import { o as useJourney, s as jsxRuntime, mt as reactModule, yt as interop } from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs } = jsxRuntime();
const { useState } = interop(reactModule(), 1);
const accountingProviders = ["Xero", "MYOB", "QuickBooks Online"];
const accountingLogos = {
  Xero: "xero",
  MYOB: "myob",
  "QuickBooks Online": "quickbooks",
};

const bankProvider = "Open Banking";
const demoBusinessBanks = ["Commonwealth Bank", "ANZ", "NAB", "Westpac", "Macquarie Bank", "Bendigo Bank", "Bank of Queensland"];

const bankSearchTerms = {
  "Commonwealth Bank": ["CBA", "CommBank"],
  ANZ: ["Australia and New Zealand Banking Group"],
  NAB: ["National Australia Bank"],
  Westpac: ["Westpac Banking Corporation"],
  "Bank of Queensland": ["BOQ"],
};
const bankLogos = {
  "Commonwealth Bank": "commonwealth",
  ANZ: "anz",
  NAB: "nab",
  Westpac: "westpac",
};
const normaliseBankSearch = value => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function connectedBusinessBanks(record) {
  return Array.isArray(record?.institutions) ? record.institutions : [];
}
const aud = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const money = amount => aud.format(amount);
const monthLabel = new Intl.DateTimeFormat("en-AU", { month: "short", year: "numeric", timeZone: "UTC" });

export function entityKey(business) {
  const abn = String(business?.abn ?? "").replace(/\D/g, "");
  return abn.length === 11 ? abn : "";
}

export function exampleMonths(period = 14) {
  return Array.from({ length: period }, (_, index) => {
    const offset = index + 14 - period;
    return [monthLabel.format(new Date(Date.UTC(2025, 8 + offset, 1))), 62000 + offset * 900,
      51000 + offset * 550, 189000 + offset * 4200, 113000 + offset * 1350];
  });
}

function ReportTable({ caption, columns, rows }) {
  return jsx("div", { className: "entity-table-wrap", tabIndex: 0, role: "region", "aria-label": caption, children: jsxs("table", {
    children: [
      jsx("caption", { className: "sr-only", children: caption }),
      jsx("thead", { children: jsx("tr", { children: columns.map(column => jsx("th", { scope: "col", children: column }, column)) }) }),
      jsx("tbody", { children: rows.map(([label, ...values]) => jsxs("tr", { children: [
        jsx("th", { scope: "row", children: label }),
        ...values.map((value, index) => jsx("td", { children: value }, index)),
      ] }, label)) }),
    ],
  }) });
}

function report(title, child) {
  return jsxs("details", { className: "entity-report", children: [jsx("summary", { children: title }), child] }, title);
}

const sampleXeroAccounts = {
  sales: ["200", "Sales"],
  costs: ["400", "Operating expenses"],
  cash: ["090", "Business bank account"],
  receivables: ["610", "Accounts receivable"],
  equipment: ["720", "Equipment"],
  vehicles: ["740", "Motor vehicles"],
  inventory: ["630", "Inventory"],
  payables: ["800", "Accounts payable"],
  gst: ["820", "GST payable"],
  payg: ["825", "PAYG withholding payable"],
  payrollAccruals: ["830", "Payroll accruals"],
  termDebt: ["910", "Business term loan"],
  equity: ["960", "Retained earnings"],
  wages: ["477", "Gross wages"],
  super: ["478", "Employer super"],
};

function AccountingReports({ provider }) {
  const [period, setPeriod] = useState(14);
  const months = exampleMonths(period);
  const latest = months.at(-1);
  const latestProfit = latest[1] - latest[2];
  const openingProfit = months[0][1] - months[0][2];
  const currentLiabilities = 38200;
  const nonCurrentLiabilities = latest[4] - currentLiabilities;
  const isXero = provider === "Xero";
  const label = key => {
    const [code, name] = sampleXeroAccounts[key];
    return isXero ? `${code} · ${name}` : name;
  };
  const balances = [
    [label("cash"), 43800],
    [label("receivables"), 58300],
    [label("inventory"), latest[3] - 196100],
    [label("equipment"), 67000],
    [label("vehicles"), 27000],
    ["Total assets", latest[3]],
    [label("payables"), 26400],
    [label("gst"), 7600],
    [label("payrollAccruals"), 4200],
    ["Current liabilities", currentLiabilities],
    [label("termDebt"), nonCurrentLiabilities],
    ["Non-current liabilities", nonCurrentLiabilities],
    ["Total liabilities", latest[4]],
    [label("equity"), latest[3] - latest[4]],
    ["Total equity", latest[3] - latest[4]],
  ];
  return jsxs("div", { className: "entity-reports", children: [
    jsxs("section",{className:"cfo-sample-insights",children:[
      jsx("h3",{children:`Sample ${provider} report insights`}),
      jsx("p",{children:`Monthly profit moves from ${money(openingProfit)} to ${money(latestProfit)} over the period shown.`}),
      jsx("p",{children:"Outstanding customer invoices have a weighted average age of 36 days. Outstanding supplier bills average 24 days. Check when each is due to plan cash flow."}),
    ]}),
    isXero && jsx("p", { className: "entity-demo", children: "Xero account codes shown here are examples. Live reports would use the connected organisation’s chart of accounts." }),
    jsxs("label", { className: "entity-period", children: ["Trailing report period", jsx("select", {
      value: period, onChange: event => setPeriod(Number(event.target.value)),
      children: [12, 13, 14].map(value => jsx("option", { value, children: `${value} months` }, value)),
    })] }),
    report("Profit & loss and balance sheet history", jsx(ReportTable, {
      caption: "Monthly sample financial history",
      columns: ["Month", label("sales"), label("costs"), "Net profit", "Total assets", "Total liabilities"],
      rows: months.map(([month, revenue, expenses, assets, liabilities]) =>
        [month, ...[revenue, expenses, revenue - expenses, assets, liabilities].map(money)]),
    })),
    report("Aged receivables and payables", jsx(ReportTable, {
      caption: "Sample aged receivables and payables",
      columns: ["Outstanding", "Amount", "Weighted average age"],
      rows: [[label("receivables"), money(58300), "36 days"], [label("payables"), money(26400), "24 days"]],
    })),
    report("Tax and payroll summaries", jsx(ReportTable, {
      caption: "Sample tax and payroll summaries",
      columns: ["Item", "Amount", "Period"],
      rows: [[label("gst"), money(7600), "Latest quarter"], [label("payg"), money(12900), "Latest quarter"],
        [label("wages"), money(129400), "Trailing 12 months"], [label("super"), money(15528), "Trailing 12 months"]],
    })),
    report("BAS history · up to 24 months", jsx(ReportTable, {
      caption: "Sample BAS quarterly history",
      columns: ["Quarter ending", "GST on sales", "GST credits", "Net GST"],
      rows: Array.from({ length: 8 }, (_, index) => {
        const sales = 14200 + index * 380;
        const credits = 8400 + index * 180;
        return [monthLabel.format(new Date(Date.UTC(2024, 11 + index * 3, 1))), money(sales), money(credits), money(sales - credits)];
      }),
    })),
    report("Balance sheet and fixed asset register", jsxs("div", { children: [
      jsx(ReportTable, { caption: "Sample balance sheet as at " + latest[0], columns: ["Balance sheet", "Amount"],
        rows: balances.map(([name, amount]) => [name, money(amount)]) }),
      jsx(ReportTable, { caption: "Sample fixed assets", columns: ["Fixed asset", "Cost", "Book value"],
        rows: [[label("equipment"), money(92000), money(67000)], [label("vehicles"), money(38000), money(27000)]] }),
    ] })),
  ] });
}

export function EntityConnections() {
  const { state, setField } = useJourney();
  const key = entityKey(state.business);
  const connected = state.entityConnections?.[key] ?? {};
  const [provider, select] = useState(null);
  const [authorised, setAuthorised] = useState(false);
  const [bank, setBank] = useState("");
  const [bankSearch, setBankSearch] = useState("");
  const query = normaliseBankSearch(bankSearch);
  const bankMatches = names => names.filter(name => [name, ...(bankSearchTerms[name] ?? [])]
    .some(term => query.length > 3
      ? normaliseBankSearch(term).includes(query)
      : term.toLowerCase().split(/[^a-z0-9]+/).some(word => word.startsWith(query))));
  const banks = connectedBusinessBanks(connected.bank);
  const remainingBanks = demoBusinessBanks.filter(name => !banks.includes(name));
  const choosingBank = provider === bankProvider;

  function choose(next) {
    select(next);
    setAuthorised(false);
    setBank("");
    setBankSearch("");
  }
  function update(kind, record) {
    if (!key) return;
    setField("entityConnections", records => ({
      ...records, [key]: { ...records?.[key], [kind]: record },
    }));
    choose(null);
  }
  function changeBank(name, disconnect = false) {
    if (!key || !demoBusinessBanks.includes(name)) return;
    setField("entityConnections", records => {
      const entity = records?.[key] ?? {};
      const previous = connectedBusinessBanks(entity.bank);
      const institutions = disconnect ? previous.filter(item => item !== name) : [...new Set([...previous, name])];
      return { ...records, [key]: { ...entity, bank: institutions.length ? { provider: bankProvider, institutions } : null } };
    });
    choose(null);
  }
  return jsxs("section", { className: "entity-card", "aria-labelledby": "entity-connect-heading", children: [
    jsx("h2", { id: "entity-connect-heading", children: "Connect the entity’s financial data" }),
    jsxs("aside", { className: "entity-finance-prep", "aria-label": "What directors need to prepare", children: [
      jsx("h3", { children: "Have your business financials ready" }),
      jsx("p", { children: "I’m Anika. I’ll guide you through connecting your accounting software and company bank accounts so we can review your application. Have an authorised director ready to approve access." }),
      jsxs("ul", { children: [
        jsxs("li", { children: [jsx("strong", { children: "Accounting software. " }), "Have your Xero, MYOB or QuickBooks Online sign-in ready. Aim to have at least six months of reconciled records, with transactions matched to your bank activity. Your assessor may ask for a longer history."] }),
        jsxs("li", { children: [jsx("strong", { children: "Company banking. " }), "Use Open Banking to select your institution. You’ll sign in with your bank and approve sharing for the business accounts you choose. Repeat for each institution the business uses."] }),
      ] }),
      jsx("p", { children: "Access is read-only. You can review the imported figures in the Entity summary before continuing to director details." }),
    ] }),
    jsx("p", { className: "entity-demo", children: "Demo connections use sample reports. No provider sign-in or data transfer takes place." }),
    !key && jsx("p", { role: "status", children: "Enter the entity’s ABN in Business details to enable connections." }),
    jsx("div", { className: "entity-provider-grid", children: accountingProviders.map(name => {
      const kind = "accounting";
      const active = connected[kind]?.provider === name;
      return jsxs("div", { children: [
        jsxs("span", { className: "entity-provider-name", children: [
          jsx("img", { src: new URL(`./accounting-${accountingLogos[name]}.svg`, import.meta.url).href, width: 28, height: 28, alt: "" }),
          jsx("strong", { children: name }),
        ] }),
        jsx("small", { children: active ? "Sample connection active" : "Accounting reports and balances" }),
        jsx("button", { type: "button", className: active ? undefined : "entity-primary", disabled: !key, onClick: () => active ? update(kind, null) : choose(name),
          children: active ? "Disconnect" : "Connect", "aria-label": `${active ? "Disconnect" : "Connect"} ${name}` }),
      ] }, name);
    }) }),
    jsxs("div", { className: "entity-bank-picker", children: [
      jsx("h3", { children: "Company banking" }),
      jsx("p", { children: "Connect the bank accounts used by this business through Open Banking. You can add more than one institution." }),
      banks.length > 0 && jsx("ul", { children: banks.map(name => jsxs("li", { children: [
        jsx("span", { children: `${name} · Demo connected` }),
        jsx("button", { type: "button", onClick: () => changeBank(name, true), "aria-label": `Disconnect ${name}`, children: "Disconnect" }),
      ] }, name)) }),
      jsx("button", { type: "button", disabled: !key || !remainingBanks.length, onClick: () => choose(bankProvider),
        className: "entity-primary", children: banks.length ? "Add another company bank" : "Connect a company bank" }),
    ] }),
    provider && key && jsxs("fieldset", { className: "entity-consent", children: [
      jsx("legend", { children: `Authorise ${choosingBank ? bank || "your company bank" : provider} for ${state.business.entityName || "this entity"}` }),
      choosingBank && jsxs("div", { className: "entity-bank-search", children: [
        jsxs("label", { children: [
          "Search for your bank",
          jsx("input", { type: "search", placeholder: "Try CommBank, NAB or BOQ", value: bankSearch,
            onChange: event => setBankSearch(event.target.value) }),
        ] }),
        jsxs("div", { className: "entity-bank-options", role: "group", "aria-label": "Available banking institutions",
          children: bankMatches(remainingBanks).map(name => {
            const logo = bankLogos[name];
            return jsxs("button", { type: "button", "aria-pressed": bank === name,
              onClick: () => { setBank(name); setAuthorised(false); }, children: [
                logo && jsx("img", { src: new URL(`./bank-${logo}.svg`, import.meta.url).href, width: 48, height: 25, alt: "" }),
                jsx("span", { children: name }),
              ] }, name);
          }),
        }),
        !bankMatches(remainingBanks).length && jsx("p", { role: "status", children: bankMatches(banks).length
          ? "This bank is already connected." : "No available banks match. Try another name or abbreviation." }),
        bank && jsx("p", { role: "status", children: `Selected bank · ${bank}` }),
      ] }),
      jsxs("div",{className:"entity-read-scope",children:[
        jsx(AnikaAvatar,{size:32}),
        jsxs("div",{children:[
          jsx("strong",{children:"Anika AI · What I’d read"}),
          jsx("p",{children:choosingBank?"Read-only balances and transactions from the business accounts you choose. In the live journey you approve access at your bank.":"Read-only access to these reports, where available:"}),
          !choosingBank&&jsx("ul",{children:["Profit and loss and balance sheets for the last 12–14 months","Aged receivables and payables, plus the fixed asset register","Tax and payroll summaries, and up to 24 months of BAS history"].map(text=>jsx("li",{children:text},text))}),
          jsx("small",{children:"This demo uses sample data."}),
        ]})
      ]}),
      jsxs("label", { className:"entity-confirm-authority", children: [
        jsx("input", { type: "checkbox", checked: authorised, onChange: event => setAuthorised(event.target.checked) }),
        " I am authorised to share this entity’s financial data for the business loan application.",
      ] }),
      (!authorised || (choosingBank && !bank)) && jsx("p", { children: choosingBank && !bank ? "Choose a bank and confirm your authority to continue." : "Confirm your authority to enable authorisation." }),
      jsxs("div", { className: "entity-actions", children: [
        jsx("button", { type: "button", onClick: () => choose(null), children: "Cancel" }),
        jsx("button", { type: "button", className: "entity-primary", disabled: !authorised || (choosingBank && !bank), onClick: () => choosingBank ? changeBank(bank) : update("accounting", { provider }), children: "Authorise demo connection" }),
      ] }),
    ] }),
  ] });
}

export function businessFinancialYears(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", month: "numeric", year: "numeric" }).formatToParts(now);
  const value = type => Number(parts.find(part => part.type === type)?.value);
  const latest = value("year") - Number(value("month") < 7);
  return [latest, latest - 1];
}

function enteredMoney(amount) {
  if (amount == null || String(amount).trim() === "") return "Not entered";
  const value = Number(String(amount).replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? money(value) : "Not entered";
}

function parseMoney(amount) {
  if (amount == null || String(amount).trim() === "") return null;
  const value = Number(String(amount).replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? value : null;
}

function sumEntries(entries, amount) {
  const values = (entries ?? []).map(entry => parseMoney(amount(entry))).filter(Number.isFinite);
  return values.length ? values.reduce((sum,value)=>sum+value,0) : null;
}

export function EntityFinancialSummary({ state, serviceability, onEdit }) {
  const key = entityKey(state.business);
  const connected = state.entityConnections?.[key] ?? {};
  const dscr = serviceability?.dscr;
  const financials = state.businessFinancials ?? {};
  const [latest] = businessFinancialYears();
  const sales = year => financials.financialYearEnd === String(year) ? financials.turnover
    : financials.previousFinancialYearEnd === String(year) ? financials.previousTurnover : null;
  const totalAssets = sumEntries(state.businessAssets, item => item.value);
  const totalDebts = sumEntries(state.businessLiabilities, item => {
    if (!["overdraft", "creditcard"].includes(item.type)) return item.balance;
    const limit = parseMoney(item.limit);
    const balance = parseMoney(item.balance);
    return limit === null && balance === null ? null : Math.max(limit ?? 0, balance ?? 0);
  });
  const reviews = (state.businessLiabilities ?? []).filter(item => item.reviewRefinance).length;
  const rows = [
    ["Business structure", state.business.structure ? state.business.structure.replace(/^./, char => char.toUpperCase()) : "Not entered"],
    ["Industry", state.business.industry || "Not entered"],
    [`Sales · FY${latest}`, enteredMoney(sales(latest))],
    ["Business assets", enteredMoney(totalAssets)],
    ["Business liabilities and credit limits", enteredMoney(totalDebts)],
  ];

  return jsxs("section", { className: "entity-card entity-overview", "aria-labelledby": "entity-summary-heading", children: [
    jsxs("header", { children: [
      jsx(AnikaAvatar,{size:36}),
      jsxs("div", {className:"entity-overview-name", children: [
        jsx("span",{className:"match-explanation-byline",children:"Anika AI"}),
        jsx("h2", { id: "entity-summary-heading", children: "Entity summary" }),
        jsx("p", { children: [state.business.entityName || "Business entity", key && ` · ABN ${key}`] }),
      ] }),
      jsx("button", { type: "button", className: "summary-edit-btn", onClick: onEdit, "data-edit-target": "financials", "aria-label": "Edit sales and data sources (opens that step, then brings you back here)", children: "Edit sales and data sources" }),
    ] }),
    jsx("dl",{className:"entity-overview-grid",children:rows.map(([label,value])=>jsxs("div",{children:[jsx("dt",{children:label}),jsx("dd",{children:value})]},label))}),
    jsx("p", { children: `Accounting: ${connected.accounting?.provider ?? "No connection"} · Banking: ${connectedBusinessBanks(connected.bank).join(", ") || "No institution selected"}` }),
    jsxs("section",{className:"entity-cfo-insights","aria-label":"Anika CFO insights",children:[
      jsxs("header",{children:[jsx(AnikaAvatar,{size:32}),jsxs("div",{children:[jsx("h3",{children:"Anika CFO insights"}),jsx("span",{children:"From your application"})]})]}),
      jsx("p",{children:totalAssets!==null&&totalDebts!==null
        ? `Assets less declared debts and credit limits: ${money(totalAssets-totalDebts)}.`
        : "Enter asset values and debt balances to see your declared net position."}),
      jsx("p",{children:Number.isFinite(dscr)&&serviceability?.mode==="dscr"
        ? `Debt service coverage ratio: ${dscr.toFixed(2)}×. This compares business earnings with assessed debt repayments.`
        : "Debt service coverage is pending. Anika needs sufficient earnings and repayment figures to estimate it."}),
      reviews>0&&jsx("p",{children:`${reviews} ${reviews===1?"facility marked":"facilities marked"} for consolidation or rate review.`}),
    ]}),
    (connected.accounting || connected.bank) && jsx("p", { className: "entity-demo", children: "Connected reports below are sample data and are excluded from the application’s assessment." }),
    connected.accounting && jsx(AccountingReports, { key: connected.accounting.provider, provider: connected.accounting.provider }),
    connectedBusinessBanks(connected.bank).length > 0 && report("Business bank activity · sample", jsx(ReportTable, {
      caption: "Sample business bank activity", columns: ["Measure", "Amount"],
      rows: [["Closing balance", money(43800)], ["Money in, last 90 days", money(183200)], ["Money out, last 90 days", money(162450)]],
    })),
  ] });
}
