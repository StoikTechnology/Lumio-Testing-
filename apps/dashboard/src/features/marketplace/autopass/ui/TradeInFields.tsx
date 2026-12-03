import { APX_CSS } from "./styles";

/**
 * Structured trade-in details. AutoPass stores trade-in as encrypted free text, so the fields are
 * serialised into one consistent line the dealer can read; photos go up as deal documents.
 */
export interface TradeIn {
  include: boolean;
  year: string;
  make: string;
  model: string;
  odometer: string;
  rego: string;
  condition: "Excellent" | "Good" | "Fair" | "Needs work";
  financeOwing: "no" | "yes";
  payout: string;
  expected: string;
  notes: string;
}

export const EMPTY_TRADE: TradeIn = { include: false, year: "", make: "", model: "", odometer: "", rego: "", condition: "Good", financeOwing: "no", payout: "", expected: "", notes: "" };

/** Prefill from the member's current Lumio loan vehicle. */
export const MEMBER_HILUX: TradeIn = {
  include: true, year: "2024", make: "Toyota", model: "Hilux SR5 Double Cab", odometer: "12400", rego: "", condition: "Good",
  financeOwing: "yes", payout: "43090", expected: "50000", notes: "Glacier White, serviced on schedule",
};

const n = (s: string) => Number(s.replace(/[^\d.]/g, "")) || 0;

export function tradeInText(t: TradeIn) {
  if (!t.include || !t.make.trim()) return "";
  const parts = [
    `${t.year} ${t.make} ${t.model}`.trim(),
    t.odometer && `${n(t.odometer).toLocaleString()} km`,
    t.rego && `rego ${t.rego.toUpperCase()}`,
    `${t.condition.toLowerCase()} condition`,
    t.financeOwing === "yes" ? `finance owing${t.payout ? ` (payout about $${n(t.payout).toLocaleString()})` : ""}` : "no finance owing",
    t.expected && `expecting around $${n(t.expected).toLocaleString()}`,
    t.notes,
  ];
  return parts.filter(Boolean).join(" · ");
}

export function tradeInError(t: TradeIn) {
  if (!t.include) return "";
  if (!t.make.trim() || !t.model.trim()) return "Add your trade-in's make and model.";
  if (!/^(19|20)\d{2}$/.test(t.year)) return "Add the trade-in's year, e.g. 2019.";
  if (!n(t.odometer)) return "Add the odometer reading.";
  return "";
}

export function TradeInFields({ value: t, onChange, compact, onUseCurrent }: { value: TradeIn; onChange: (t: TradeIn) => void; compact?: boolean; onUseCurrent?: () => void }) {
  const set = (k: keyof TradeIn) => (e: { target: { value: string } }) => onChange({ ...t, [k]: e.target.value });
  return (
    <div className="apx">
      <style>{APX_CSS}</style>
      <label className="apx-row" style={{ cursor: "pointer", fontSize: 10, fontWeight: 750, color: "#334155" }}>
        <input type="checkbox" checked={t.include} onChange={() => onChange({ ...t, include: !t.include })} />
        Add a trade-in
        {!t.include && onUseCurrent && (
          <button type="button" className="apx-btn apx-btn--quiet apx-btn--sm" onClick={(e) => { e.preventDefault(); onUseCurrent(); }}>
            <i className="ti ti-car" aria-hidden="true" />Use my 2024 HiLux
          </button>
        )}
      </label>
      {t.include && (
        <div className={compact ? "apx-grid2" : "apx-grid3"} style={{ marginTop: 8 }}>
          <div className="apx-field"><label htmlFor="ti-year">Year</label><input id="ti-year" inputMode="numeric" value={t.year} onChange={set("year")} placeholder="2019" /></div>
          <div className="apx-field"><label htmlFor="ti-make">Make</label><input id="ti-make" value={t.make} onChange={set("make")} placeholder="Mazda" /></div>
          <div className="apx-field"><label htmlFor="ti-model">Model and variant</label><input id="ti-model" value={t.model} onChange={set("model")} placeholder="3 G25 Touring" /></div>
          <div className="apx-field"><label htmlFor="ti-km">Odometer (km)</label><input id="ti-km" inputMode="numeric" value={t.odometer} onChange={set("odometer")} /></div>
          <div className="apx-field"><label htmlFor="ti-rego">Registration (optional)</label><input id="ti-rego" value={t.rego} onChange={set("rego")} style={{ textTransform: "uppercase" }} /></div>
          <div className="apx-field">
            <label htmlFor="ti-cond">Condition</label>
            <select id="ti-cond" value={t.condition} onChange={set("condition")}>{["Excellent", "Good", "Fair", "Needs work"].map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div className="apx-field">
            <label htmlFor="ti-owing">Finance owing?</label>
            <select id="ti-owing" value={t.financeOwing} onChange={set("financeOwing")}><option value="no">No</option><option value="yes">Yes</option></select>
          </div>
          {t.financeOwing === "yes" && <div className="apx-field"><label htmlFor="ti-payout">Approx. payout ($)</label><input id="ti-payout" inputMode="numeric" value={t.payout} onChange={set("payout")} /></div>}
          <div className="apx-field"><label htmlFor="ti-exp">Price you're hoping for ($, optional)</label><input id="ti-exp" inputMode="numeric" value={t.expected} onChange={set("expected")} /></div>
          {!compact && <div className="apx-field" style={{ gridColumn: "1 / -1" }}><label htmlFor="ti-notes">Notes (optional)</label><input id="ti-notes" value={t.notes} onChange={set("notes")} placeholder="Service history, damage, accessories" /></div>}
        </div>
      )}
    </div>
  );
}
