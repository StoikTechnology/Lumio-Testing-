import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
const { jsx, jsxs } = jsxRuntime();

const payments = {
  family: {
    ftbA: "Family Tax Benefit Part A",
    ftbB: "Family Tax Benefit Part B",
  },
  pension: {
    carer: "Carer Payment",
    dsp: "Disability Support Pension (DSP)",
    parentingSingle: "Parenting Payment (single)",
    parentingPartnered: "Parenting Payment (partnered)",
  },
};

const periods = { weekly: 52, fortnightly: 26, monthly: 12, annually: 1 };

export function centrelinkEntry(group, entries) {
  const selected = Object.entries(entries).filter(([key]) => Object.hasOwn(payments[group], key));
  let total = 0;
  for (const [, entry] of selected) {
    const parsed = Number(String(entry.amount ?? "").replace(/[$,\s]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0 || !Object.hasOwn(periods, entry.frequency)) return { amount: "", frequency: "", payments: entries };
    total += parsed * periods[entry.frequency];
  }
  return { amount: total || "", frequency: total ? "annually" : "", payments: entries };
}

export function CentrelinkIncome({ group, entry, onChange }) {
  const entries = entry.payments ?? {};
  const set = (key, value) => onChange(centrelinkEntry(group, { ...entries, [key]: value }));
  const toggle = key => {
    const next = { ...entries };
    if (Object.hasOwn(next, key)) delete next[key];
    else {
      if (key === "parentingSingle") delete next.parentingPartnered;
      if (key === "parentingPartnered") delete next.parentingSingle;
      next[key] = { amount: "", frequency: "" };
    }
    onChange(centrelinkEntry(group, next));
  };
  return jsxs("fieldset", { className: "centrelink-payments", children: [
    jsx("legend", { children: "Select the payments you receive" }),
    !entry.payments && entry.amount && jsx("p", { children: `Your previous combined amount was $${entry.amount} (${entry.frequency}). Select the payments you receive to enter each amount separately.` }),
    jsx("div", { className: "centrelink-choices", children: Object.entries(payments[group]).map(([key, label]) =>
      jsx("button", { type: "button", "aria-pressed": Object.hasOwn(entries, key), onClick: () => toggle(key), children: label }, key)) }),
    ...Object.entries(payments[group]).filter(([key]) => Object.hasOwn(entries, key)).map(([key, label]) =>
      jsxs("div", { className: "centrelink-payment", children: [
        jsx("strong", { children: label }),
        jsxs("label", { children: ["Amount before tax", jsx("input", { className: "inp", inputMode: "decimal", placeholder: "$0", value: entries[key].amount, onChange: event => set(key, { ...entries[key], amount: event.target.value }) })] }),
        jsxs("label", { children: ["Frequency", jsx("select", {
          className: "sel", value: entries[key].frequency, onChange: event => set(key, { ...entries[key], frequency: event.target.value }),
          children: ["", ...Object.keys(periods)].map(value => jsx("option", { value, children: value ? value[0].toUpperCase() + value.slice(1) : "How often?" }, value)),
        })] }),
      ] }, key)),
  ] });
}
