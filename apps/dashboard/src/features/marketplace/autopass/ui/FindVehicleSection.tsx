/**
 * "Find me a vehicle": the customer describes what they want and sends a sourcing request to up to
 * three AutoPass dealers (one deal each), optionally with a trade-in and shared with their broker.
 */
import { useEffect, useMemo, useState } from "react";
import type { AutopassState } from "../useAutopass";
import type { FindPrefill } from "@/features/marketplace/components/BuildVehicleSection";
import { LUMIO_BROKER } from "../brokerProfile";
import { TradeInFields, tradeInError, tradeInText, EMPTY_TRADE, MEMBER_HILUX } from "./TradeInFields";
import { AnikaNote, ErrorNote, Styles, dollars } from "./common";

const BODIES = ["SUV", "Ute", "Sedan", "Hatch", "Wagon", "People mover"];
const FUELS = ["Hybrid", "Electric", "Plug-in hybrid", "Petrol", "Diesel"];

export function FindVehicleSection({ store, prefill, onSent }: { store: AutopassState; prefill?: FindPrefill | null; onSent: (firstDealId: string) => void }) {
  const [make, setMake] = useState(prefill?.make ?? "");
  const [model, setModel] = useState(prefill?.model ?? "");
  const [variant, setVariant] = useState(prefill?.variant ?? "");
  const [bodies, setBodies] = useState<string[]>(["SUV"]);
  const [fuels, setFuels] = useState<string[]>(["Hybrid"]);
  const [yearFrom, setYearFrom] = useState("2022");
  const [maxKm, setMaxKm] = useState("40000");
  const [budget, setBudget] = useState(String(prefill?.budget ?? 60000));
  const [notes, setNotes] = useState(prefill?.notes ?? "");
  const [trade, setTrade] = useState(EMPTY_TRADE);
  const [shareBroker, setShareBroker] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const brokerOrg = store.brokers[0]?.id ?? LUMIO_BROKER.org;

  useEffect(() => {
    if (prefill) { setMake(prefill.make); setModel(prefill.model); setVariant(prefill.variant); setBudget(String(prefill.budget)); setNotes(prefill.notes); }
  }, [prefill]);

  // Anika suggests dealers: same make first, then those with the most matching stock, Queensland first.
  const suggested = useMemo(() => {
    const score = (d: { id: string; name: string }) => {
      const stock = store.stock.filter((v) => v.dealer_org === d.id);
      return (make && d.name.toLowerCase().includes(make.toLowerCase()) ? 100 : 0)
        + stock.filter((v) => bodies.some((b) => v.body.toLowerCase().includes(b.toLowerCase()))).length * 10
        + stock.filter((v) => fuels.some((f) => v.fuel.toLowerCase().includes(f.split(" ")[0].toLowerCase()))).length * 8
        + (/brisbane|qld/i.test(d.name + stock.map((v) => v.location).join(" ")) ? 15 : 0);
    };
    return store.dealers.slice().sort((a, b) => score(b) - score(a));
  }, [store.dealers, store.stock, make, bodies, fuels]);
  // A named make pre-selects that brand's dealers only; otherwise the three best stock matches.
  const sameMake = make.trim() ? suggested.filter((d) => d.name.toLowerCase().includes(make.trim().toLowerCase())) : [];
  const defaults = (sameMake.length ? sameMake : suggested).slice(0, 3).map((d) => d.id);
  const chosen = picked.length ? picked : defaults;
  const toggle = (list: string[], set: (x: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const toggleDealer = (id: string) => {
    const base = picked.length ? picked : chosen;
    if (base.includes(id)) setPicked(base.filter((x) => x !== id));
    else if (base.length < 3) setPicked([...base, id]);
  };

  const send = async () => {
    const tErr = tradeInError(trade);
    if (tErr) return setError(tErr);
    if (!(Number(budget) >= 5000)) return setError("Add your budget so dealers can match it.");
    if (!chosen.length) return setError("Choose at least one dealer.");
    setError("");
    const what = [make, model, variant].filter(Boolean).join(" ") || `${bodies.join("/") || "vehicle"}`;
    const brief = [`Looking for: ${what}.`, bodies.length && `Body: ${bodies.join(", ")}.`, fuels.length && `Fuel: ${fuels.join(", ")}.`,
      `${yearFrom ? `${yearFrom} or newer` : "Any year"}, under ${Number(maxKm || 0).toLocaleString()} km.`, `Budget up to ${dollars(Number(budget))} drive-away.`,
      notes.trim() && `Must-haves: ${notes.trim()}.`, "I'm in Brisbane QLD; include delivery if you're interstate."].filter(Boolean).join(" ");
    const spec = { make: make || "Any", model: model || bodies.join("/") || "Any", variant, colour: "", options: [...bodies, ...fuels, yearFrom && `${yearFrom}+`, maxKm && `<${maxKm} km`].filter(Boolean) as string[], max_price_cents: Number(budget) * 100 };
    const ids = await store.run("find", async () => {
      const out: string[] = [];
      for (const dealer of chosen) {
        const { id } = await store.api.request({ dealer_org: dealer, brief, order_type: "sourcing", spec, trade_in: tradeInText(trade) });
        if (shareBroker) await store.api.linkBroker(id, brokerOrg);
        out.push(id);
      }
      if (shareBroker && !store.grants.some((g) => g.broker_org === brokerOrg && g.active)) await store.api.grantBroker(brokerOrg, { authority: "negotiate", aion_consent: true });
      return out;
    });
    if (ids?.length) onSent(ids[0]);
    else setError(store.error || "Could not send your request.");
  };

  return (
    <section className="apx" aria-labelledby="find-title" style={{ display: "grid", gap: 14 }}>
      <Styles />
      <div className="apx-card apx-pad" style={{ background: "linear-gradient(120deg,#22174F,#5B3FD0)", color: "#fff", border: 0 }}>
        <div className="apx-eyebrow" style={{ color: "#D6CCFF" }}>Find me a vehicle</div>
        <h2 id="find-title" style={{ font: "700 18px/1.3 Sora,Inter,sans-serif", marginTop: 4 }}>Tell dealers what you want. They come back with offers.</h2>
        <p style={{ color: "#E4DEFF", fontSize: 10, marginTop: 4 }}>Your request goes to up to three AutoPass dealers. Each one replies in My deals with a vehicle offer, and a trade-in offer if you add one.</p>
      </div>

      <div className="apx-card apx-pad">
        <div className="apx-grid3">
          <div className="apx-field"><label htmlFor="fv-make">Make (optional)</label><input id="fv-make" value={make} onChange={(e) => setMake(e.target.value)} placeholder="Toyota" /></div>
          <div className="apx-field"><label htmlFor="fv-model">Model (optional)</label><input id="fv-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="RAV4" /></div>
          <div className="apx-field"><label htmlFor="fv-var">Variant or grade</label><input id="fv-var" value={variant} onChange={(e) => setVariant(e.target.value)} placeholder="Cruiser Hybrid AWD" /></div>
        </div>
        <div className="apx-label" style={{ marginTop: 12 }}>Body type</div>
        <div className="apx-row" style={{ marginTop: 6 }}>{BODIES.map((b) => <button key={b} type="button" className="apx-chip" aria-pressed={bodies.includes(b)} onClick={() => toggle(bodies, setBodies, b)}>{b}</button>)}</div>
        <div className="apx-label" style={{ marginTop: 12 }}>Fuel</div>
        <div className="apx-row" style={{ marginTop: 6 }}>{FUELS.map((f) => <button key={f} type="button" className="apx-chip" aria-pressed={fuels.includes(f)} onClick={() => toggle(fuels, setFuels, f)}>{f}</button>)}</div>
        <div className="apx-grid3" style={{ marginTop: 12 }}>
          <div className="apx-field"><label htmlFor="fv-year">Year from</label><input id="fv-year" inputMode="numeric" value={yearFrom} onChange={(e) => setYearFrom(e.target.value.replace(/[^\d]/g, ""))} /></div>
          <div className="apx-field"><label htmlFor="fv-km">Maximum kilometres</label><input id="fv-km" inputMode="numeric" value={maxKm} onChange={(e) => setMaxKm(e.target.value.replace(/[^\d]/g, ""))} /></div>
          <div className="apx-field"><label htmlFor="fv-budget">Budget, drive-away ($)</label><input id="fv-budget" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ""))} /></div>
        </div>
        <div className="apx-field" style={{ marginTop: 12 }}><label htmlFor="fv-notes">Must-haves and nice-to-haves</label><textarea id="fv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="7 seats, tow bar, white or grey, Apple CarPlay" /></div>
      </div>

      <div className="apx-card apx-pad">
        <div className="apx-between"><b>Send to these dealers</b><span className="apx-help">Up to 3 · {sameMake.length ? `Anika picked the ${make.trim()} dealer${sameMake.length > 1 ? "s" : ""}; add others to compare` : "Anika's suggestions are pre-selected"}</span></div>
        <div className="apx-row" style={{ marginTop: 8 }}>
          {suggested.map((d, i) => (
            <button key={d.id} type="button" className="apx-chip" aria-pressed={chosen.includes(d.id)} onClick={() => toggleDealer(d.id)}>
              {!picked.length && defaults.includes(d.id) && <i className="ti ti-sparkles" aria-hidden="true" />}{d.name}
            </button>
          ))}
        </div>
      </div>

      <div className="apx-card apx-pad"><TradeInFields value={trade} onChange={setTrade} onUseCurrent={() => setTrade(MEMBER_HILUX)} /></div>

      <label className="apx-card apx-pad apx-row" style={{ cursor: "pointer", alignItems: "flex-start", flexWrap: "nowrap" }}>
        <input type="checkbox" checked={shareBroker} onChange={() => setShareBroker(!shareBroker)} />
        <span><b>Share with {LUMIO_BROKER.person} at {LUMIO_BROKER.name}</b><br /><span className="apx-help">She sees the dealers' offers, can negotiate for you and lines up finance. You still accept and buy.</span></span>
      </label>

      <AnikaNote>Sending to {chosen.length} dealer{chosen.length === 1 ? "" : "s"} means up to {chosen.length} competing offers. You can accept one and decline the rest; nothing is binding until you confirm a purchase.</AnikaNote>
      <ErrorNote text={error} />
      <div className="apx-row" style={{ justifyContent: "flex-end" }}>
        <button className="apx-btn" disabled={store.busy === "find"} onClick={() => void send()}><i className="ti ti-send" aria-hidden="true" />{store.busy === "find" ? "Sending…" : `Send request to ${chosen.length} dealer${chosen.length === 1 ? "" : "s"}`}</button>
      </div>
    </section>
  );
}
