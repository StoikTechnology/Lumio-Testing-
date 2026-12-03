/**
 * My deals: every AutoPass request the customer has open, with dealer offers (vehicle, trade-in,
 * delivery, accessories) to accept or decline, the package total, purchase and deposit, and one
 * conversation with the dealership salesperson and the customer's broker.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useViewport } from "@/shared/hooks/useViewport";
import type { ApDeal, ApOffer, OfferKind } from "../types";
import type { AutopassState } from "../useAutopass";
import { LUMIO_BROKER } from "../brokerProfile";
import { AnikaNote, ErrorNote, Sheet, Styles, cents, tradePayoutCents, when } from "./common";
import { DepositSheet } from "./DepositSheet";
import { BrokerSheet } from "./BrokerSheet";

const KIND: Record<OfferKind, { label: string; icon: string }> = {
  vehicle: { label: "Vehicle", icon: "ti-car" },
  trade_in: { label: "Trade-in", icon: "ti-arrows-exchange" },
  delivery: { label: "Delivery", icon: "ti-truck-delivery" },
  aftermarket: { label: "Accessories", icon: "ti-tools" },
};
const DECLINE_REASONS: Record<OfferKind, string[]> = {
  vehicle: ["The price is too high", "I found another car", "I've changed my mind"],
  trade_in: ["The value is too low", "I'm keeping my car", "I'll sell it privately"],
  delivery: ["I'll collect it myself", "The delivery cost is too high"],
  aftermarket: ["I don't need these extras", "The price is too high"],
};
const STAGES = ["Requested", "Offer accepted", "Contract pending", "Settlement pending", "Ready for handover", "Completed"];
const nowS = () => Math.floor(Date.now() / 1000);

type OfferState = "new" | "accepted" | "declined" | "expired" | "superseded";
function offerState(o: ApOffer, deal: ApDeal): OfferState {
  if (o.accepted) return "accepted";
  if (o.declined) return "declined";
  if (deal.offers.some((x) => x.kind === o.kind && x.accepted)) return "superseded";
  if (o.expires < nowS()) return "expired";
  return "new";
}
export function pendingOffers(deal: ApDeal) {
  return deal.offers.filter((o) => offerState(o, deal) === "new").length;
}
function dealTitle(d: ApDeal) {
  if (d.vehicle) return d.vehicle.title;
  if (d.spec) return `${d.order_type === "factory" ? "Build: " : "Wanted: "}${[d.spec.make, d.spec.model, d.spec.variant].filter((x) => x && x !== "Any").join(" ") || "vehicle"}`;
  return d.brief.slice(0, 60);
}
const payout = tradePayoutCents;

function nextStep(d: ApDeal): string {
  const pending = pendingOffers(d);
  const paid = d.deposits.some((p) => ["succeeded", "processing"].includes(p.state));
  if (d.status === "Cancelled") return "This request is cancelled.";
  if (d.status === "Completed") return "All done. Enjoy the car!";
  if (!d.offers.length) return `Waiting for ${d.dealer_name} to reply with an offer. You'll see it here and get a notification.`;
  if (pending && d.summary.vehicle_cents === null) return `You have ${pending} offer${pending > 1 ? "s" : ""} to review. Accept the vehicle offer to reserve the car, or decline with a reason and the dealer can revise it.`;
  if (d.status === "Test drive requested") return "Your test drive is booked. Once it's done you can confirm the purchase.";
  if (d.can.purchase) return `Vehicle offer accepted and the car is reserved for you. Next: confirm the purchase${d.broker_org ? "" : ", and send it to Sarah to finalise finance"}.`;
  if (d.status === "Contract pending" && !paid) return "Purchase confirmed. Pay a deposit to secure the car while your contract and finance are finalised.";
  if (d.status === "Contract pending") return `Deposit ${d.deposits.some((p) => p.state === "processing") ? "is processing" : "paid"}. The dealer is preparing your contract and ${d.broker_org ? "Sarah is finalising your loan" : "you can send this to Sarah for finance"}.`;
  return "The dealer is moving your deal to settlement and handover.";
}

export function DealsSection({ store, focusId, onFocus }: { store: AutopassState; focusId: string | null; onFocus: (id: string | null) => void }) {
  const { isMobile } = useViewport();
  const deals = store.deals;
  const selected = deals.find((d) => d.id === focusId) ?? (isMobile ? undefined : deals[0]);

  if (!store.ready) return <p className="apx-sub">Loading your deals…</p>;
  if (!deals.length) {
    return (
      <div className="apx apx-card apx-pad" style={{ textAlign: "center", padding: 30 }}>
        <Styles />
        <i className="ti ti-car" style={{ fontSize: 28, color: "#6648E7" }} aria-hidden="true" />
        <h3 className="apx-h" style={{ marginTop: 8 }}>No deals yet</h3>
        <p className="apx-sub">Enquire on a car in the showroom, build one, or ask dealers to find one for you. Offers appear here.</p>
      </div>
    );
  }
  return (
    <div className="apx" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "280px minmax(0,1fr)", gap: 14, alignItems: "start" }}>
      <Styles />
      {(!isMobile || !selected) && (
        <nav aria-label="Your deals" style={{ display: "grid", gap: 8 }}>
          {deals.map((d) => {
            const n = pendingOffers(d);
            const active = selected?.id === d.id;
            return (
              <button key={d.id} onClick={() => onFocus(d.id)} className="apx-card" aria-current={active ? "true" : undefined}
                style={{ textAlign: "left", padding: 10, cursor: "pointer", display: "flex", gap: 9, alignItems: "center", borderColor: active ? "#7459EB" : undefined, background: active ? "#F7F4FF" : undefined }}>
                <span style={{ width: 52, height: 40, flex: "0 0 52px", borderRadius: 8, background: d.vehicle?.photo ? `#F3F4F8 center/cover url(${d.vehicle.photo})` : "#F1EEFF", display: "grid", placeItems: "center", color: "#6648E7" }}>
                  {!d.vehicle?.photo && <i className={`ti ${d.order_type === "factory" ? "ti-tool" : "ti-search"}`} aria-hidden="true" />}
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: "block", fontSize: 10.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dealTitle(d)}</b>
                  <span className="apx-help" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.dealer_name}</span>
                  <span className="apx-row" style={{ marginTop: 3, gap: 4 }}>
                    <span className={`apx-pill ${d.status === "Cancelled" ? "apx-pill--grey" : d.status === "Requested" ? "" : "apx-pill--good"}`}>{d.status}</span>
                    {n > 0 && <span className="apx-pill apx-pill--warn">{n} new offer{n > 1 ? "s" : ""}</span>}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      )}
      {selected && <DealView key={selected.id} deal={selected} store={store} onBack={isMobile ? () => onFocus(null) : undefined} />}
    </div>
  );
}

function DealView({ deal: d, store, onBack }: { deal: ApDeal; store: AutopassState; onBack?: () => void }) {
  const [declining, setDeclining] = useState<ApOffer | null>(null);
  const [buying, setBuying] = useState(false);
  const [paying, setPaying] = useState(false);
  const [broker, setBroker] = useState(false);
  const [toast, setToast] = useState("");
  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(""), 3200); };
  const stageIdx = d.status === "Test drive requested" || d.status === "Test drive completed" ? 1 : Math.max(0, STAGES.indexOf(d.status));
  const paid = d.deposits.filter((p) => ["succeeded", "processing"].includes(p.state)).reduce((s, p) => s + p.amount_cents, 0);
  const tradePayout = d.summary.trade_in_cents ? payout(d.trade_in) : 0;
  const kinds = (["vehicle", "trade_in", "delivery", "aftermarket"] as OfferKind[]).filter((k) => d.offers.some((o) => o.kind === k));

  const accept = async (o: ApOffer) => {
    const ok = await store.run("accept", () => store.api.accept(d.id, o.id));
    if (ok) flash(o.kind === "vehicle" ? "Vehicle offer accepted. The car is reserved for you." : `${KIND[o.kind].label} offer accepted.`);
  };
  const cancel = async () => {
    const ok = await store.run("cancel", () => store.api.cancel(d.id, "Customer cancelled the request from the Lumio dashboard."));
    if (ok) flash("Request cancelled. Any reserved car is released.");
  };

  return (
    <section className="apx-card" style={{ overflow: "hidden" }} aria-label={dealTitle(d)}>
      <div className="apx-pad" style={{ display: "flex", gap: 12, alignItems: "flex-start", borderBottom: "1px solid #EEF0F5", flexWrap: "wrap" }}>
        {onBack && <button className="apx-btn apx-btn--quiet apx-btn--sm" onClick={onBack}><i className="ti ti-arrow-left" aria-hidden="true" />All deals</button>}
        {d.vehicle?.photo && <img src={d.vehicle.photo} alt="" style={{ width: 120, height: 80, objectFit: "cover", borderRadius: 10, background: "#F3F4F8" }} />}
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="apx-eyebrow">{d.order_type === "factory" ? "Factory build request" : d.order_type === "sourcing" ? "Find me a vehicle" : "Listed vehicle"}</div>
          <h3 className="apx-h" style={{ fontSize: 15, marginTop: 2 }}>{dealTitle(d)}</h3>
          <div className="apx-sub"><i className="ti ti-building-store" aria-hidden="true" /> {d.dealer_name}{d.vehicle ? ` · ${d.vehicle.location}` : ""}{d.broker_name ? ` · Shared with ${d.broker_name}` : ""}</div>
        </div>
        <span className={`apx-pill ${d.status === "Cancelled" ? "apx-pill--grey" : d.status === "Requested" ? "" : "apx-pill--good"}`}>{d.status}</span>
      </div>

      <div className="apx-pad" style={{ display: "grid", gap: 12 }}>
        <ol aria-label="Deal progress" style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gridTemplateColumns: `repeat(${STAGES.length},1fr)`, gap: 4 }}>
          {STAGES.map((s, i) => (
            <li key={s}>
              <span style={{ display: "block", height: 5, borderRadius: 9, background: d.status === "Cancelled" ? "#E5E7EB" : i < stageIdx ? "#7C5CF0" : i === stageIdx ? "#F5B83D" : "#E6E7F0" }} />
              <small style={{ display: "block", marginTop: 4, fontSize: 8, color: i === stageIdx ? "#946200" : "#8A92A6", fontWeight: i === stageIdx ? 800 : 600 }}>{s === "Offer accepted" && d.status.startsWith("Test drive") ? d.status : s}</small>
            </li>
          ))}
        </ol>

        <AnikaNote title="ANIKA · NEXT STEP">{nextStep(d)}</AnikaNote>

        {kinds.length > 0 && (
          <div>
            <h4 className="apx-h" style={{ fontSize: 12 }}>Offers</h4>
            <div className="apx-grid2" style={{ marginTop: 8 }}>
              {kinds.map((k) => d.offers.filter((o) => o.kind === k).slice().reverse().map((o, idx) => {
                const st = offerState(o, d);
                if (idx > 0 && st !== "new") return null; // show the latest offer per component plus any still open
                return (
                  <article key={o.id} className="apx-card apx-pad" style={{ borderColor: st === "accepted" ? "#9FDDC3" : st === "new" ? "#CFC4FA" : undefined, opacity: st === "declined" || st === "expired" || st === "superseded" ? 0.7 : 1 }}>
                    <div className="apx-between">
                      <span className="apx-row"><i className={`ti ${KIND[k].icon}`} style={{ color: "#6648E7" }} aria-hidden="true" /><b>{KIND[k].label}</b></span>
                      <span className={`apx-pill ${st === "accepted" ? "apx-pill--good" : st === "new" ? "" : st === "declined" ? "apx-pill--bad" : "apx-pill--grey"}`}>{{ new: "New", accepted: "Accepted", declined: "Declined", expired: "Expired", superseded: "Replaced" }[st]}</span>
                    </div>
                    <b style={{ display: "block", fontSize: 18, marginTop: 6 }}>{k === "trade_in" ? "" : ""}{cents(o.amount)}</b>
                    <p className="apx-sub" style={{ marginTop: 4 }}>{o.terms}</p>
                    {k === "trade_in" && payout(d.trade_in) > 0 && <p className="apx-help" style={{ marginTop: 4 }}>After your loan payout of about {cents(payout(d.trade_in))}, your equity would be <b>{cents(o.amount - payout(d.trade_in))}</b>.</p>}
                    {st === "declined" && o.decline_reason && <p className="apx-help" style={{ marginTop: 4 }}>You declined: {o.decline_reason}</p>}
                    {st === "new" && <p className="apx-help" style={{ marginTop: 4 }}>Valid until {when(o.expires)}</p>}
                    {st === "new" && d.can.accept && (
                      <div className="apx-row" style={{ marginTop: 8 }}>
                        <button className="apx-btn apx-btn--good apx-btn--sm" disabled={Boolean(store.busy)} onClick={() => void accept(o)}><i className="ti ti-check" aria-hidden="true" />Accept</button>
                        <button className="apx-btn apx-btn--ghost apx-btn--sm" disabled={Boolean(store.busy)} onClick={() => setDeclining(o)}>Decline</button>
                      </div>
                    )}
                  </article>
                );
              }))}
            </div>
          </div>
        )}

        {d.summary.vehicle_cents !== null && (
          <div className="apx-card apx-pad" style={{ background: "#FBFBFE" }}>
            <h4 className="apx-h" style={{ fontSize: 12 }}>Your package</h4>
            <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "5px 12px", margin: "8px 0 0", fontSize: 10.5 }}>
              <dt className="apx-sub">Vehicle</dt><dd style={{ margin: 0, fontWeight: 700 }}>{cents(d.summary.vehicle_cents)}</dd>
              {d.summary.delivery_cents > 0 && <><dt className="apx-sub">Delivery</dt><dd style={{ margin: 0, fontWeight: 700 }}>{cents(d.summary.delivery_cents)}</dd></>}
              {d.summary.aftermarket_cents > 0 && <><dt className="apx-sub">Accessories</dt><dd style={{ margin: 0, fontWeight: 700 }}>{cents(d.summary.aftermarket_cents)}</dd></>}
              {d.summary.trade_in_cents > 0 && <><dt className="apx-sub">Less trade-in</dt><dd style={{ margin: 0, fontWeight: 700 }}>−{cents(d.summary.trade_in_cents)}</dd></>}
              {tradePayout > 0 && <><dt className="apx-sub">Plus your trade-in loan payout (paid by the dealer)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{cents(tradePayout)}</dd></>}
              {paid > 0 && <><dt className="apx-sub">Less deposit paid</dt><dd style={{ margin: 0, fontWeight: 700 }}>−{cents(paid)}</dd></>}
              <dt style={{ fontWeight: 800, borderTop: "1px solid #E7E9F1", paddingTop: 6 }}>Left to pay or finance</dt>
              <dd style={{ margin: 0, fontWeight: 800, borderTop: "1px solid #E7E9F1", paddingTop: 6 }}>{cents(d.summary.net_cents + tradePayout - paid)}</dd>
            </dl>
          </div>
        )}

        <div className="apx-row">
          {d.can.purchase && <button className="apx-btn" onClick={() => setBuying(true)}><i className="ti ti-shopping-cart" aria-hidden="true" />Buy this vehicle</button>}
          {d.can.deposit && <button className="apx-btn apx-btn--good" onClick={() => setPaying(true)}><i className="ti ti-credit-card" aria-hidden="true" />Pay deposit</button>}
          {!d.broker_org && !["Cancelled", "Completed"].includes(d.status) && <button className="apx-btn apx-btn--ghost" onClick={() => setBroker(true)}><i className="ti ti-send" aria-hidden="true" />Send to my broker for finance</button>}
          {d.vehicle_id && ["Requested", "Offer accepted"].includes(d.status) && <button className="apx-btn apx-btn--ghost" onClick={() => void store.run("testdrive", () => store.api.testDrive(d.id, "Customer asked for a test drive; please suggest a time.")).then((x) => x && flash("Test drive requested. The salesperson will confirm a time."))}><i className="ti ti-steering-wheel" aria-hidden="true" />Request test drive</button>}
          {["Requested", "Offer accepted", "Test drive requested", "Test drive completed"].includes(d.status) && <button className="apx-btn apx-btn--quiet" onClick={() => void cancel()}>Cancel request</button>}
        </div>
        {d.deposits.length > 0 && (
          <div className="apx-note">
            <i className="ti ti-receipt" aria-hidden="true" />
            <span>{d.deposits.map((p) => `${cents(p.amount_cents)} by ${p.method === "card" ? "card" : "direct debit"}: ${{ requires_payment: "awaiting payment", processing: "processing", succeeded: "paid", failed: "failed", cancelled: "cancelled", refunded: "refunded" }[p.state]}`).join(" · ")}</span>
          </div>
        )}
        <ErrorNote text={store.error} />

        <Conversation deal={d} store={store} />
      </div>

      {declining && <DeclineSheet offer={declining} deal={d} store={store} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); flash("Offer declined. The dealer has been told and can send a revised offer."); }} />}
      {buying && <PurchaseSheet deal={d} store={store} paid={paid} tradePayout={tradePayout} onClose={() => setBuying(false)} onDone={() => { setBuying(false); flash("Purchase confirmed. Next, pay a deposit to secure the car."); }} />}
      {paying && <DepositSheet deal={d} store={store} onClose={() => setPaying(false)} />}
      {broker && <BrokerSheet store={store} deal={d} onClose={() => setBroker(false)} onDone={() => { setBroker(false); flash(`Shared with ${LUMIO_BROKER.person}. She's joined the conversation.`); }} />}
      {toast && <div className="apx-toast" role="status">{toast}</div>}
    </section>
  );
}

function DeclineSheet({ offer, deal, store, onClose, onDone }: { offer: ApOffer; deal: ApDeal; store: AutopassState; onClose: () => void; onDone: () => void }) {
  const reasons = DECLINE_REASONS[offer.kind];
  const [reason, setReason] = useState(reasons[0]);
  const [counter, setCounter] = useState("");
  const [note, setNote] = useState("");
  const full = [reason, counter && `I'd accept ${cents(Number(counter) * 100)}`, note.trim()].filter(Boolean).join(". ");
  const send = async () => {
    const ok = await store.run("decline", () => store.api.decline(deal.id, offer.id, full.slice(0, 500)));
    if (ok) onDone();
  };
  return (
    <Sheet title={`Decline the ${KIND[offer.kind].label.toLowerCase()} offer`} eyebrow={`${cents(offer.amount)} · ${deal.dealer_name}`} onClose={onClose}
      footer={<><button className="apx-btn apx-btn--ghost" onClick={onClose}>Back</button><button className="apx-btn" disabled={store.busy === "decline"} onClick={() => void send()}>Decline offer</button></>}>
      <div className="apx-label">Why?</div>
      <div className="apx-row" style={{ marginTop: 6 }}>{reasons.map((r) => <button key={r} type="button" className="apx-chip" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
      {(offer.kind === "vehicle" || offer.kind === "trade_in") && (
        <div className="apx-field" style={{ marginTop: 10 }}><label htmlFor="dc-counter">{offer.kind === "trade_in" ? "Value you'd accept ($, optional)" : "Price you'd accept ($, optional)"}</label>
          <input id="dc-counter" inputMode="numeric" value={counter} onChange={(e) => setCounter(e.target.value.replace(/[^\d]/g, ""))} /></div>
      )}
      <div className="apx-field" style={{ marginTop: 10 }}><label htmlFor="dc-note">Anything else? (optional)</label><input id="dc-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <p className="apx-help" style={{ marginTop: 10 }}>The dealer sees your reason and can send a revised offer. Your other offers on this deal stay as they are.</p>
      <div style={{ marginTop: 8 }}><ErrorNote text={store.error} /></div>
    </Sheet>
  );
}

function PurchaseSheet({ deal, store, paid, tradePayout, onClose, onDone }: { deal: ApDeal; store: AutopassState; paid: number; tradePayout: number; onClose: () => void; onDone: () => void }) {
  const [ok, setOk] = useState(false);
  const [note, setNote] = useState("");
  const pendingOther = deal.offers.filter((o) => o.kind !== "vehicle" && offerState(o, deal) === "new");
  const confirm = async () => {
    const r = await store.run("purchase", () => store.api.purchase(deal.id, note.trim()));
    if (r) onDone();
  };
  return (
    <Sheet title="Confirm you want to buy" eyebrow={dealTitle(deal)} onClose={onClose}
      footer={<><button className="apx-btn apx-btn--ghost" onClick={onClose}>Back</button><button className="apx-btn" disabled={!ok || store.busy === "purchase"} onClick={() => void confirm()}><i className="ti ti-shopping-cart" aria-hidden="true" />Confirm purchase</button></>}>
      <div className="apx-note"><i className="ti ti-receipt" aria-hidden="true" /><span>Package {cents(deal.summary.net_cents)}{deal.summary.trade_in_cents ? " after trade-in" : ""}{tradePayout ? `, plus ${cents(tradePayout)} trade-in payout handled by the dealer` : ""}{paid ? `, less ${cents(paid)} deposit` : ""}.</span></div>
      {pendingOther.length > 0 && <div className="apx-note apx-note--warn" style={{ marginTop: 8 }}><i className="ti ti-alert-triangle" aria-hidden="true" /><span>You still have {pendingOther.map((o) => KIND[o.kind].label.toLowerCase()).join(" and ")} offer{pendingOther.length > 1 ? "s" : ""} open. Accept or decline them first if you want them in the package.</span></div>}
      <div className="apx-field" style={{ marginTop: 10 }}><label htmlFor="pc-note">Note for the dealer (optional)</label><input id="pc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. we'd like to collect on a Saturday" /></div>
      <label className="apx-row" style={{ marginTop: 10, alignItems: "flex-start", cursor: "pointer", flexWrap: "nowrap" }}>
        <input type="checkbox" checked={ok} onChange={() => setOk(!ok)} />
        <span className="apx-help" style={{ color: "#334155" }}>I want to buy this vehicle on these terms. The dealer will send a contract of sale to sign{deal.broker_org ? " and my broker will finalise finance" : ""}. No payment is taken by confirming.</span>
      </label>
      <div style={{ marginTop: 8 }}><ErrorNote text={store.error} /></div>
    </Sheet>
  );
}

function Conversation({ deal: d, store }: { deal: ApDeal; store: AutopassState }) {
  const [text, setText] = useState("");
  const [upload, setUpload] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const people = useMemo(() => {
    const names = new Map<string, string>();
    const roles = new Map<string, string>();
    d.messages.filter((m) => m.kind !== "event" && m.author !== d.customer_id).forEach((m) => { names.set(m.author, m.author_name); roles.set(m.author, m.author_role ?? "participant"); });
    return [...names.entries()].map(([id, name]) => ({ id, name, broker: roles.get(id) === "broker" }));
  }, [d.messages, d.customer_id]);
  const salesperson = people.find((p) => !p.broker);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [d.messages.length]);

  const send = async () => {
    if (!text.trim()) return;
    const ok = await store.run("message", () => store.api.message(d.id, text.trim()));
    if (ok) setText("");
  };
  const attach = async (file: File | undefined) => {
    if (!file) return;
    const r = await store.run("upload", async () => {
      const doc = await store.api.uploadDocument(d.id, file);
      await store.api.message(d.id, `Uploaded ${file.name}${doc.state === "clean" ? "" : " (being scanned)"}.`);
      return doc;
    });
    setUpload(r ? `${file.name} uploaded` : "");
  };

  return (
    <div className="apx-card" style={{ overflow: "hidden" }}>
      <div className="apx-pad apx-between" style={{ borderBottom: "1px solid #EEF0F5" }}>
        <div>
          <h4 className="apx-h" style={{ fontSize: 12 }}>Conversation</h4>
          <div className="apx-row" style={{ marginTop: 5, gap: 5 }}>
            <span className="apx-pill apx-pill--grey">You</span>
            <span className="apx-pill"><i className="ti ti-building-store" aria-hidden="true" />{salesperson ? `${salesperson.name}, ${d.dealer_name}` : d.dealer_name}</span>
            {d.broker_org && <span className="apx-pill apx-pill--good"><i className="ti ti-briefcase" aria-hidden="true" />{people.find((p) => p.broker)?.name ?? "Your broker"}, {d.broker_name}</span>}
          </div>
        </div>
        <span className="apx-help">Everyone on this deal sees these messages</span>
      </div>
      <div style={{ maxHeight: 320, overflowY: "auto", padding: 12, display: "grid", gap: 8, background: "#FAFBFD" }}>
        {d.messages.map((m) => {
          if (m.kind === "event") return <div key={m.id} className="apx-help" style={{ textAlign: "center", padding: "2px 20px" }}><i className="ti ti-point-filled" aria-hidden="true" /> {m.body} · {when(m.created)}</div>;
          const mine = m.author === d.customer_id;
          const isBroker = m.author_role === "broker";
          return (
            <div key={m.id} style={{ justifySelf: mine ? "end" : "start", maxWidth: "82%" }}>
              {!mine && <div className="apx-help" style={{ marginBottom: 2 }}>{m.author_name}{isBroker ? " · your broker" : ` · ${d.dealer_name}`}</div>}
              <div style={{ padding: "8px 11px", borderRadius: 12, fontSize: 10.5, lineHeight: 1.5, background: mine ? "linear-gradient(135deg,#6648E7,#8750E9)" : isBroker ? "#EAF8F2" : "#fff", color: mine ? "#fff" : "#1E2542", border: mine ? 0 : "1px solid #E7E9F1" }}>{m.body}</div>
              <div className="apx-help" style={{ textAlign: mine ? "right" : "left", marginTop: 2 }}>{when(m.created)}</div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <div className="apx-pad" style={{ borderTop: "1px solid #EEF0F5" }}>
        {d.broker_org && <div className="apx-row" style={{ marginBottom: 6 }}><button type="button" className="apx-chip" onClick={() => setText((t) => (t.startsWith("@Sarah") ? t : `@Sarah ${t}`))}><i className="ti ti-at" aria-hidden="true" />Ask Sarah about finance</button></div>}
        <div className="apx-row" style={{ flexWrap: "nowrap", alignItems: "flex-end" }}>
          <div className="apx-field" style={{ flex: 1 }}>
            <label htmlFor={`msg-${d.id}`} className="apx-help" style={{ position: "absolute", left: -9999 }}>Message</label>
            <textarea id={`msg-${d.id}`} value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} placeholder={`Message ${salesperson?.name ?? "the dealer"}${d.broker_org ? " and Sarah" : ""}`} style={{ minHeight: 40 }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          </div>
          <label className="apx-btn apx-btn--quiet" title="Attach a photo or document (trade-in photos, ID, payout letter)" style={{ cursor: "pointer" }}>
            <i className="ti ti-paperclip" aria-hidden="true" /><span style={{ position: "absolute", left: -9999 }}>Attach file</span>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" style={{ display: "none" }} onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <button className="apx-btn" disabled={!text.trim() || store.busy === "message"} onClick={() => void send()}><i className="ti ti-send" aria-hidden="true" />Send</button>
        </div>
        {upload && <p className="apx-help" style={{ marginTop: 4 }}>{upload}. Files are scanned before the dealer can open them.</p>}
        {d.documents.length > 0 && <p className="apx-help" style={{ marginTop: 4 }}>Documents on this deal: {d.documents.map((x) => x.name.split(":").slice(1).join(":")).join(", ")}</p>}
      </div>
    </div>
  );
}
