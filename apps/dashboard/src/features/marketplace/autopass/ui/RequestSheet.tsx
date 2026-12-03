/** Enquire about, make an offer on, or reserve a listed vehicle. Creates an AutoPass request with trade-in. */
import { useState } from "react";
import type { Vehicle } from "@/features/marketplace/types";
import type { AutopassState } from "../useAutopass";
import { TradeInFields, tradeInError, tradeInText, EMPTY_TRADE, MEMBER_HILUX } from "./TradeInFields";
import { AnikaNote, ErrorNote, Sheet, dollars, openDealFor } from "./common";

export type RequestIntent = "question" | "offer" | "reserve";

const INTENTS: { k: RequestIntent; label: string; icon: string; hint: string }[] = [
  { k: "question", label: "Ask a question", icon: "ti-message-question", hint: "Availability, history, inspection or anything else." },
  { k: "offer", label: "Make an offer", icon: "ti-currency-dollar", hint: "Name your price; the dealer replies with a formal offer." },
  { k: "reserve", label: "Buy at this price", icon: "ti-shopping-cart", hint: "Ask for a formal drive-away offer so you can accept and pay a deposit." },
];

export function RequestSheet({ vehicle, store, initialIntent = "question", onClose, onSent }: { vehicle: Vehicle; store: AutopassState; initialIntent?: RequestIntent; onClose: () => void; onSent: (dealId: string) => void }) {
  const ap = vehicle.autopass!;
  const existing = openDealFor(store.deals, ap.id);
  const [intent, setIntent] = useState<RequestIntent>(initialIntent);
  const [offer, setOffer] = useState(String(Math.round(vehicle.price * 0.97 / 100) * 100));
  const [note, setNote] = useState("");
  const [trade, setTrade] = useState(EMPTY_TRADE);
  const [error, setError] = useState("");
  const interstate = !ap.location.includes("QLD");

  const brief = () => {
    const head = intent === "offer" ? `I'd like to offer ${dollars(Number(offer) || 0)} drive-away for the ${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant} (VIN ending ${ap.vin.slice(-6)}).`
      : intent === "reserve" ? `I'd like to buy the ${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant} (VIN ending ${ap.vin.slice(-6)}) at the advertised ${dollars(vehicle.price)}. Please send a formal drive-away offer so I can accept and pay a deposit.`
      : `Hi, I'm interested in the ${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant} (VIN ending ${ap.vin.slice(-6)}).`;
    return [head, note.trim(), interstate ? "I'm in Brisbane QLD, so please include a delivery quote." : ""].filter(Boolean).join(" ");
  };

  const send = async () => {
    const tErr = tradeInError(trade);
    if (tErr) return setError(tErr);
    if (intent === "offer" && !(Number(offer) > 1000)) return setError("Enter the price you'd like to offer.");
    if (intent === "question" && !note.trim()) return setError("Add your question for the dealer.");
    setError("");
    const out = await store.run("request", () => store.api.request({ dealer_org: ap.dealer_org, vehicle_id: ap.id, brief: brief(), trade_in: tradeInText(trade), order_type: "enquiry" }));
    if (out) onSent(out.id);
    else setError(store.error || "Could not send your request.");
  };

  if (existing) {
    return (
      <Sheet title="You already have a request on this car" eyebrow={ap.dealership} onClose={onClose}
        footer={<button className="apx-btn" onClick={() => onSent(existing.id)}>Open it in My deals <i className="ti ti-arrow-right" aria-hidden="true" /></button>}>
        <p className="apx-sub">Status: <b>{existing.status}</b>. Messages, offers and your trade-in for this vehicle are all in that deal.</p>
      </Sheet>
    );
  }

  return (
    <Sheet title={`${vehicle.year} ${vehicle.make} ${vehicle.model}`} eyebrow={`Contact ${ap.dealership}`} onClose={onClose} wide
      footer={<><button className="apx-btn apx-btn--ghost" onClick={onClose}>Cancel</button><button className="apx-btn" disabled={store.busy === "request"} onClick={() => void send()}><i className="ti ti-send" aria-hidden="true" />{store.busy === "request" ? "Sending…" : "Send to dealer"}</button></>}>
      <div className="apx-grid3" role="radiogroup" aria-label="What would you like to do?">
        {INTENTS.map((x) => (
          <button key={x.k} type="button" role="radio" aria-checked={intent === x.k} onClick={() => setIntent(x.k)} className="apx-card apx-pad"
            style={{ textAlign: "left", cursor: "pointer", borderColor: intent === x.k ? "#7459EB" : undefined, background: intent === x.k ? "#F7F4FF" : undefined }}>
            <i className={`ti ${x.icon}`} style={{ color: "#6648E7", fontSize: 16 }} aria-hidden="true" />
            <b style={{ display: "block", marginTop: 5, fontSize: 10.5 }}>{x.label}</b>
            <span className="apx-help">{x.hint}</span>
          </button>
        ))}
      </div>
      <div className="apx-grid2" style={{ marginTop: 12 }}>
        {intent === "offer" && (
          <div className="apx-field"><label htmlFor="rq-offer">Your offer, drive-away ($)</label>
            <input id="rq-offer" inputMode="numeric" value={offer} onChange={(e) => setOffer(e.target.value.replace(/[^\d]/g, ""))} />
            <span className="apx-help">Advertised {dollars(vehicle.price)}</span></div>
        )}
        <div className="apx-field" style={{ gridColumn: intent === "offer" ? undefined : "1 / -1" }}>
          <label htmlFor="rq-note">{intent === "question" ? "Your question" : "Message (optional)"}</label>
          <textarea id="rq-note" maxLength={1200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={intent === "question" ? "Is it still available? Any accident history?" : "Anything the dealer should know"} />
        </div>
      </div>
      <div className="apx-card apx-pad" style={{ marginTop: 12 }}>
        <TradeInFields value={trade} onChange={setTrade} onUseCurrent={() => setTrade(MEMBER_HILUX)} />
        {trade.include && <p className="apx-help" style={{ marginTop: 6 }}>The dealer replies with a separate trade-in offer you can accept or decline. You can add photos in My deals once the request is open.</p>}
      </div>
      {interstate && <div style={{ marginTop: 10 }}><AnikaNote>This car is in {ap.location}. Your request asks for a delivery quote to Brisbane, which arrives as its own offer.</AnikaNote></div>}
      <div style={{ marginTop: 10 }}><ErrorNote text={error} /></div>
    </Sheet>
  );
}
