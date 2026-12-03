/**
 * "Send to my broker": shares the deal with the customer's Lumio broker (AutoPass link-broker, with
 * explicit consent), sets what the broker may do for them, and hands the vehicle to the Lumio finance
 * application so the loan can be finalised against the real package.
 */
import { useEffect, useMemo, useState } from "react";
import type { Vehicle } from "@/features/marketplace/types";
import type { ApDeal } from "../types";
import type { AutopassState } from "../useAutopass";
import { LUMIO_BROKER } from "../brokerProfile";
import { recordFinanceHandoff } from "../financeHandoff";
import { AnikaNote, ErrorNote, Sheet, cents, dollars, openDealFor, tradePayoutCents } from "./common";

export function BrokerSheet({ store, vehicle, deal, onClose, onDone }: { store: AutopassState; vehicle?: Vehicle; deal?: ApDeal; onClose: () => void; onDone: (dealId: string) => void }) {
  const ap = vehicle?.autopass;
  const current = deal ?? openDealFor(store.deals, ap?.id);
  const brokers = store.brokers.length ? store.brokers : [{ id: LUMIO_BROKER.org, name: LUMIO_BROKER.name }];
  const [broker, setBroker] = useState(current?.broker_org ?? brokers[0].id);
  const grant = store.grants.find((g) => g.broker_org === broker && g.active);
  const [authority, setAuthority] = useState<"negotiate" | "purchase">(grant?.authority ?? "negotiate");
  const price = current?.summary.vehicle_cents ? current.summary.vehicle_cents / 100 : current?.vehicle ? current.vehicle.price_cents / 100 : vehicle?.price ?? 0;
  const [maxPrice, setMaxPrice] = useState(String(Math.ceil((price * 1.02) / 500) * 500));
  const [aion, setAion] = useState(grant?.aion_consent ?? true);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [estimate, setEstimate] = useState<{ monthly: number; financed: number } | null>(null);
  const title = current?.vehicle?.title ?? (vehicle ? `${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant}` : current?.spec ? `${current.spec.make} ${current.spec.model} ${current.spec.variant ?? ""}` : "this vehicle");

  // Same inputs the broker will use: accepted components, trade-in payout, and deposit actually paid
  // (or a $7,000 planning deposit when nothing is agreed yet).
  const scenario = useMemo(() => {
    const s = current?.summary;
    const paid = (current?.deposits ?? []).filter((p) => ["succeeded", "processing"].includes(p.state)).reduce((n, p) => n + p.amount_cents, 0);
    const tradeIn = s?.trade_in_cents ?? 0;
    return {
      vehicle_cents: Math.round((s?.vehicle_cents ?? price * 100) || 100), trade_in_cents: tradeIn,
      trade_in_payout_cents: tradeIn ? tradePayoutCents(current?.trade_in ?? "") : 0, delivery_cents: s?.delivery_cents ?? 0,
      aftermarket_cents: s?.aftermarket_cents ?? 0, deposit_cents: paid || (tradeIn ? 0 : 700000), financed_fees_cents: 49500,
      annual_rate_percent: "7.29", months: 60, balloon_cents: 0,
    };
  }, [current, price]);

  useEffect(() => {
    if (!current?.id) {
      // No deal yet: estimate locally with the same formula the gateway uses.
      const p = Math.max(0, scenario.vehicle_cents + scenario.delivery_cents + scenario.financed_fees_cents + scenario.trade_in_payout_cents - scenario.trade_in_cents - scenario.deposit_cents);
      const r = 7.29 / 1200;
      setEstimate({ financed: p, monthly: Math.round((p * r) / (1 - (1 + r) ** -60)) });
      return;
    }
    store.api.financeScenario(current.id, scenario).then((x) => setEstimate({ monthly: x.monthly_payment_cents, financed: x.financed_cents })).catch(() => setEstimate(null));
  }, [current?.id, scenario, store.api]);

  const send = async () => {
    if (!consent) return setError("Tick the consent box so your broker can see this deal.");
    setError("");
    const id = await store.run("broker", async () => {
      const dealId = current?.id ?? (await store.api.request({ dealer_org: ap!.dealer_org, vehicle_id: ap!.id, order_type: "enquiry",
        brief: `I'd like to buy the ${title} (VIN ending ${ap!.vin.slice(-6)}). My Lumio broker is finalising finance and may contact you about the package.` })).id;
      if (!current?.broker_org) await store.api.linkBroker(dealId, broker);
      await store.api.grantBroker(broker, { authority, max_price_cents: authority === "purchase" ? Number(maxPrice) * 100 : null, aion_consent: aion });
      recordFinanceHandoff({ dealId, title, priceCents: Math.round(price * 100), dealer: current?.dealer_name ?? ap?.dealership ?? "", broker: brokers.find((b) => b.id === broker)?.name ?? broker });
      return dealId;
    });
    if (id) onDone(id);
    else setError(store.error || "Could not share with your broker.");
  };

  return (
    <Sheet title="Send to my broker to finalise finance" eyebrow={title} onClose={onClose} wide
      footer={<><button className="apx-btn apx-btn--ghost" onClick={onClose}>Cancel</button><button className="apx-btn" disabled={store.busy === "broker"} onClick={() => void send()}><i className="ti ti-send" aria-hidden="true" />{store.busy === "broker" ? "Sending…" : `Send to ${LUMIO_BROKER.person.split(" ")[0]}`}</button></>}>
      <div className="apx-grid2">
        <div className="apx-card apx-pad">
          <div className="apx-label">Broker</div>
          <select aria-label="Broker" className="apx-field" value={broker} onChange={(e) => setBroker(e.target.value)} disabled={Boolean(current?.broker_org)}
            style={{ width: "100%", marginTop: 6, minHeight: 34, border: "1px solid #DFE3EE", borderRadius: 10, padding: "0 10px" }}>
            {brokers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.id === LUMIO_BROKER.org ? ` · ${LUMIO_BROKER.person}` : ""}</option>)}
          </select>
          <div className="apx-label" style={{ marginTop: 12 }}>What can your broker do?</div>
          <label className="apx-row" style={{ marginTop: 6, alignItems: "flex-start", cursor: "pointer", flexWrap: "nowrap" }}>
            <input type="radio" checked={authority === "negotiate"} onChange={() => setAuthority("negotiate")} />
            <span><b>Negotiate for me</b><br /><span className="apx-help">They can talk to the dealer and see offers. You accept and buy.</span></span>
          </label>
          <label className="apx-row" style={{ marginTop: 8, alignItems: "flex-start", cursor: "pointer", flexWrap: "nowrap" }}>
            <input type="radio" checked={authority === "purchase"} onChange={() => setAuthority("purchase")} />
            <span><b>Negotiate and buy for me</b><br /><span className="apx-help">They can also accept offers and confirm the purchase, up to your limit.</span></span>
          </label>
          {authority === "purchase" && (
            <div className="apx-field" style={{ marginTop: 8 }}><label htmlFor="bk-max">Maximum package price ($)</label>
              <input id="bk-max" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/[^\d]/g, ""))} /></div>
          )}
          <label className="apx-row" style={{ marginTop: 10, alignItems: "flex-start", cursor: "pointer", flexWrap: "nowrap" }}>
            <input type="checkbox" checked={aion} onChange={() => setAion(!aion)} />
            <span className="apx-help" style={{ color: "#46506B" }}>Let my broker use my finance approval to check this car fits it. The dealer sees only the approved buying budget, never my income or bank details.</span>
          </label>
        </div>
        <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
          <div className="apx-card apx-pad">
            <div className="apx-eyebrow">Finance estimate</div>
            <b style={{ display: "block", fontSize: 20, marginTop: 4 }}>{estimate ? (estimate.financed > 0 ? `${cents(estimate.monthly)}/mo` : "No loan needed") : "…"}</b>
            <span className="apx-help">{estimate ? `${cents(estimate.financed)} financed at 7.29% p.a. over 60 months, including $495 lender fees${scenario.trade_in_cents ? `, your accepted trade-in${scenario.trade_in_payout_cents ? " and its loan payout" : ""}` : ""}${scenario.deposit_cents ? `, after a ${cents(scenario.deposit_cents)} deposit` : ""}. Estimate only; your broker confirms the lender's figures.` : "Calculating"}</span>
          </div>
          <AnikaNote>Sending the car to {LUMIO_BROKER.person} lets her match your loan to the dealer's real package: price{current?.summary.delivery_cents ? ", delivery" : ""}{current?.summary.trade_in_cents ? ", trade-in" : ""} and any payout. She joins this deal's conversation, so you can talk to her and the salesperson in one place.</AnikaNote>
          <label className="apx-row" style={{ alignItems: "flex-start", cursor: "pointer", flexWrap: "nowrap" }}>
            <input type="checkbox" checked={consent} onChange={() => setConsent(!consent)} />
            <span className="apx-help" style={{ color: "#334155" }}>I agree to share this deal (vehicle, offers, trade-in and messages) with {brokers.find((b) => b.id === broker)?.name}. I can revoke this in My broker at any time.</span>
          </label>
          {price > 0 && <span className="apx-help">Package price used: {dollars(price)}</span>}
        </div>
      </div>
      <div style={{ marginTop: 10 }}><ErrorNote text={error} /></div>
    </Sheet>
  );
}
