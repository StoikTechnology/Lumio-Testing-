// HECS-HELP debt: a switch under the income amounts on the Income step.
//
// Switched on, it adds a HECS-HELP debt to Liabilities > Other debt (source "hecs") with the amount owing the
// customer enters and the compulsory repayment worked out from their taxable income. That liability item is the
// only record: the switch is on while the item exists and Other debt is switched on, so a change on either screen
// shows on the other. Both assessment engines read it like any other debt (monthlyRepayments, currentBalance), and
// it can't be paid off with the new loan.
//
// Compulsory repayments use the ATO's marginal rates for 2026–27 (ato.gov.au, "Study and training support loans
// rates and repayment thresholds"). Update HELP_YEAR and HELP_BANDS each July.
import { mt as reactModule, yt as interop, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { t as ToggleSwitch } from "./ToggleSwitch-tqpMFGlP.js";
import { AnikaAvatar } from "./AnikaPresence.js";

const React = interop(reactModule(), 1);
const k = jsxRuntime();

export const HELP_YEAR = "2026–27";
export const HELP_THRESHOLD = 69528;
// [lower bound, base repayment, cents per dollar over the lower bound]; 10% of all repayment income at the top.
const HELP_BANDS = [[69528, 0, 0.15], [129717, 9028, 0.17]];
const HELP_TOP = 186050;

const HECS_LENDER = "Australian Taxation Office";
const NON_TAXABLE = ["family", "child"];
const PER_YEAR = { weekly: 52, fortnightly: 26, monthly: 12, annually: 1 };
const amount = value => parseFloat(String(value ?? "").replace(/[$,\s]/g, "")) || 0;
const money = value => "$" + Math.round(value).toLocaleString("en-AU");

/** Yearly compulsory HELP repayment for a repayment income (ATO 2026–27 marginal rates). */
export function helpAnnualRepayment(income) {
  if (!(income > HELP_THRESHOLD)) return 0;
  if (income > HELP_TOP) return income * 0.1;
  const [from, base, rate] = income > HELP_BANDS[1][0] ? HELP_BANDS[1] : HELP_BANDS[0];
  return base + (income - from) * rate;
}

/** The yearly income entered on the Income step, leaving out non-taxable Centrelink family payments. */
export function taxableIncome(state) {
  return (state?.incomeTypes ?? []).reduce((total, type) => {
    if (NON_TAXABLE.includes(type)) return total;
    const entry = state.incomeEntries?.[type] ?? {};
    return total + amount(entry.amount) * (PER_YEAR[entry.frequency] ?? 1);
  }, 0);
}

export const helpMonthlyRepayment = state => Math.round(helpAnnualRepayment(taxableIncome(state)) / 12);

/** [itemId, item] for the HECS-HELP debt in Other debt, or null. */
export function hecsEntry(state, { evenIfOff = false } = {}) {
  if (!evenIfOff && !state?.liabilities?.other) return null;
  const items = state?.liabilitiesData?.other?.items ?? {};
  return Object.entries(items).find(([, item]) => item?.source === "hecs") ?? null;
}

const isBlank = item => !Object.values(item ?? {}).some(value => value !== "" && value != null && value !== false);

function withHecs(data, monthly) {
  const current = data ?? { nextId: 1, items: {} };
  // Drop empty rows left by switching Other debt on and off, so they don't ask to be filled in.
  const items = Object.fromEntries(Object.entries(current.items ?? {}).filter(([, item]) => !isBlank(item)));
  const existing = Object.entries(items).find(([, item]) => item?.source === "hecs");
  const id = existing ? existing[0] : String(Math.max(current.nextId ?? 1, 1));
  return {
    nextId: existing ? current.nextId : Number(id) + 1,
    items: {
      ...items,
      [id]: { lender: HECS_LENDER, description: "HECS-HELP debt", currentBalance: "", ...existing?.[1],
        source: "hecs", monthlyRepayments: String(monthly), consolidate: false },
    },
  };
}

function withoutHecs(data) {
  const items = Object.fromEntries(Object.entries(data?.items ?? {}).filter(([, item]) => item?.source !== "hecs" && !isBlank(item)));
  return { nextId: data?.nextId ?? 2, items };
}

/** Keeps the HECS-HELP repayment in step with the income entered. Used on the Income and Liabilities steps. */
export function useHecsRepaymentSync(state, setField) {
  const entry = hecsEntry(state, { evenIfOff: true });
  const monthly = helpMonthlyRepayment(state);
  const stored = entry ? entry[1].monthlyRepayments : null;
  React.useEffect(() => {
    if (!entry || String(stored) === String(monthly)) return;
    setField("liabilitiesData", previous => ({ ...previous, other: withHecs(previous?.other, monthly) }));
  }, [entry?.[0], stored, monthly]);
}

/** The switch and amount owing, shown under the income amounts. */
export function HecsDebtField({ state, setField }) {
  useHecsRepaymentSync(state, setField);
  const entry = hecsEntry(state);
  const on = !!entry;
  const income = taxableIncome(state);
  const yearly = helpAnnualRepayment(income);
  const monthly = Math.round(yearly / 12);
  const balance = entry?.[1].currentBalance ?? "";
  const othersLeft = Object.values(state.liabilitiesData?.other?.items ?? {}).some(item => item?.source !== "hecs" && !isBlank(item));

  const toggle = () => {
    if (on) {
      setField("liabilitiesData", previous => ({ ...previous, other: withoutHecs(previous?.other) }));
      if (!othersLeft) setField("liabilities", previous => ({ ...previous, other: false }));
      return;
    }
    setField("liabilitiesData", previous => ({ ...previous, other: withHecs(previous?.other, monthly) }));
    setField("liabilities", previous => ({ ...previous, other: true }));
    setField("noLiabilities", false);
  };
  const setBalance = value => setField("liabilitiesData", previous => {
    const other = withHecs(previous?.other, monthly);
    const id = Object.keys(other.items).find(key => other.items[key].source === "hecs");
    return { ...previous, other: { ...other, items: { ...other.items, [id]: { ...other.items[id], currentBalance: value } } } };
  });

  const note = !income
    ? "Enter your income above and I'll work out your compulsory repayment."
    : yearly > 0
      ? `At ${money(income)} a year, your compulsory repayment is about ${money(monthly)} a month (${money(yearly)} a year). Lenders count this as a regular commitment.`
      : `Your income is under the ${money(HELP_THRESHOLD)} repayment threshold, so there's no compulsory repayment right now. Lenders still see the amount owing.`;

  return k.jsxs("div", { className: "hecs-row" + (on ? " on" : ""), "data-req": "income-hecs", children: [
    k.jsxs("div", { className: "hecs-head", children: [
      k.jsxs("div", { className: "hecs-head-text", children: [
        k.jsx("span", { className: "hecs-title", id: "hecs-label", children: "Do you have a HECS-HELP debt?" }),
        k.jsx("span", { className: "hecs-hint", children: "Includes HELP, VET Student Loans and other study loans with the ATO." }),
      ] }),
      k.jsxs("span", { className: "hecs-switch", children: [
        k.jsx("span", { className: "hecs-switch-state", "aria-hidden": "true", children: on ? "Yes" : "No" }),
        k.jsx(ToggleSwitch, { label: "Do you have a HECS-HELP debt?", on, onToggle: toggle }),
      ] }),
    ] }),
    on && k.jsxs("div", { className: "hecs-body", children: [
      k.jsxs("div", { className: "fld hecs-balance", children: [
        k.jsxs("label", { className: "fl", htmlFor: "hecs-balance", children: ["Amount owing ", k.jsx("span", { className: "req-star", children: "*" })] }),
        k.jsx("input", { id: "hecs-balance", className: "inp", placeholder: "$0", inputMode: "decimal", autoComplete: "off", value: balance, onChange: event => setBalance(event.target.value.replace(/[^0-9.]/g, "")) }),
        k.jsx("span", { className: "hecs-help", children: "Find it in myGov under ATO, then Loans." }),
      ] }),
      k.jsxs("div", { className: "hecs-note", role: "status", children: [
        k.jsx(AnikaAvatar, { size: 26 }),
        k.jsxs("p", { children: [note, " ", k.jsx("strong", { children: "I've added it to your liabilities." })] }),
      ] }),
    ] }),
  ] });
}

/** Read-only summary of the HECS-HELP debt in Liabilities > Other debt. */
export function HecsLiabilityNote({ values }) {
  const monthly = amount(values?.monthlyRepayments);
  return k.jsxs("div", { className: "hecs-liability-note", children: [
    k.jsx("strong", { children: "HECS-HELP debt, added from your income" }),
    k.jsx("span", { children: monthly > 0
      ? `Compulsory repayment about ${money(monthly)} a month, worked out from your income (ATO rates ${HELP_YEAR}). Change the amount owing here or on the Income step.`
      : `No compulsory repayment at your income (ATO rates ${HELP_YEAR}). Change the amount owing here or on the Income step.` }),
  ] });
}
