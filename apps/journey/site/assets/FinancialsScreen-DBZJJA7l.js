import { EntityConnections, businessFinancialYears } from "./EntityFinancials.js";
import { dt as stepNumber, o as useJourney, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { n as ContinueButton, r as Actions, t as BackButton } from "./Button-BQk14aoZ.js";
import { t as ScreenHeader } from "./ScreenHeader-wPV9TNuH.js";
import { n as CardTitle, t as Card } from "./Card--xM-phGO.js";
import { n as FormField } from "./FormField-Dx5v3MPz.js";
import { t as MoneyInput } from "./MoneyInput-DW3ncxGV.js";

const { jsx, jsxs } = jsxRuntime();

export function FinancialsScreen() {
  const { state, setField, next, prev } = useJourney();
  const financials = state.businessFinancials;
  const [latest, previous] = businessFinancialYears();
  function update(fields) {
    setField("businessFinancials", current => ({ ...current, ...fields }));
  }
  return jsxs("div", { className: "screen-enter", children: [
    jsx(ScreenHeader, { eyebrow: `Step ${stepNumber("financials")} · Business financials`, title: "Business", titleGradient: "financials", sub: "Enter last year’s sales or connect your accounting software for detailed reports." }),
    jsxs(Card, { children: [
      jsx(CardTitle, { icon: "FileSpreadsheet", children: "What were your business sales last financial year?" }),
      jsx(FormField, { label: `Sales for the year ended 30 June ${latest} (optional)`, hint: "Enter total sales before GST.", htmlFor: "entity-turnover", children:
        jsx(MoneyInput, { id: "entity-turnover", value: financials.financialYearEnd === String(latest) ? financials.turnover : "", onChange: turnover => update({
          ...(financials.financialYearEnd === String(previous) && financials.previousFinancialYearEnd !== String(previous)
            ? { previousTurnover: financials.turnover, previousFinancialYearEnd: String(previous) } : {}),
          turnover, financialYearEnd: String(latest),
        }) }),
      }),
    ] }),
    jsx(EntityConnections, {}),
    jsxs(Actions, { children: [jsx(BackButton, { onClick: prev, children: "← Back" }), jsx(ContinueButton, { onClick: next, children: "Business assets and liabilities →" })] }),
  ] });
}
