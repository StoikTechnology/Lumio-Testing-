/**
 * Pay a deposit on an accepted package, by card (credit or debit) or BECS direct debit.
 * 1. Amount + method → AutoPass creates a provider intent (server checks stage and limits).
 * 2. Provider's hosted fields collect the card/bank details (Stripe in live mode; sandbox in preview).
 * 3. The deal shows the outcome AutoPass records from the provider's signed webhook.
 */
import { useEffect, useRef, useState } from "react";
import type { ApDeal, DepositStart } from "../types";
import type { AutopassState } from "../useAutopass";
import { mountPaymentElement, type MountedPayment } from "./stripeElements";
import { AnikaNote, ErrorNote, Sheet, cents } from "./common";

type Method = "card" | "becs_debit";

export function DepositSheet({ deal, store, onClose }: { deal: ApDeal; store: AutopassState; onClose: () => void }) {
  const cap = Math.min(1000000, Math.max(0, deal.summary.net_cents));
  const suggested = Math.max(10000, Math.min(cap, Math.round(((deal.summary.vehicle_cents ?? 0) * 0.1) / 10000) * 10000));
  const [amount, setAmount] = useState(String(suggested / 100));
  const [method, setMethod] = useState<Method>("card");
  const [intent, setIntent] = useState<DepositStart | null>(null);
  const [sandboxCard, setSandboxCard] = useState<"ok" | "declined">("ok");
  const [ddr, setDdr] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<"" | "succeeded" | "processing" | "failed">("");
  const mountRef = useRef<HTMLDivElement>(null);
  const mounted = useRef<MountedPayment | null>(null);
  const amountCents = Math.round(Number(amount || 0) * 100);

  useEffect(() => {
    if (!intent || intent.provider === "sandbox" || !mountRef.current) return;
    let cancelled = false;
    mountPaymentElement(mountRef.current, intent.publishable_key, intent.client_secret)
      .then((m) => { if (cancelled) m.destroy(); else mounted.current = m; })
      .catch((e) => setError(e.message));
    return () => { cancelled = true; mounted.current?.destroy(); mounted.current = null; };
  }, [intent]);

  const start = async () => {
    if (amountCents < 10000) return setError("The minimum deposit is $100.");
    if (amountCents > cap) return setError(`The most you can pay as a deposit on this package is ${cents(cap)}.`);
    setError("");
    const out = await store.run("deposit", () => store.api.startDeposit(deal.id, amountCents, method));
    if (out) setIntent(out);
    else setError(store.error || "Could not start the deposit.");
  };

  const pay = async () => {
    if (!intent) return;
    if (method === "becs_debit" && !ddr) return setError("Accept the Direct Debit Request to continue.");
    setError("");
    if (intent.provider === "sandbox") {
      const outcome = method === "becs_debit" ? "processing" : sandboxCard === "ok" ? "succeeded" : "failed";
      const ok = await store.run("pay", () => store.api.sandboxConfirm(deal.id, intent.id, outcome));
      if (ok) setResult(outcome);
      return;
    }
    const r = await mounted.current?.confirm();
    if (!r?.ok) return setError(r?.message ?? "Payment was not completed.");
    setResult(method === "becs_debit" ? "processing" : "succeeded"); // provisional; AutoPass shows the webhook-confirmed state
    await store.refresh();
  };

  if (result) {
    const good = result !== "failed";
    return (
      <Sheet title={result === "succeeded" ? "Deposit paid" : result === "processing" ? "Direct debit started" : "Payment didn't go through"} eyebrow={deal.vehicle?.title ?? deal.dealer_name} onClose={onClose}
        footer={<button className="apx-btn" onClick={onClose}>Back to my deal</button>}>
        <div className={`apx-note ${good ? "apx-note--good" : "apx-note--warn"}`}>
          <i className={`ti ${good ? "ti-circle-check" : "ti-alert-triangle"}`} aria-hidden="true" />
          <span>{result === "succeeded" ? `${cents(amountCents)} was paid to ${deal.dealer_name}. It's recorded on your deal and the dealer and your broker have been notified.`
            : result === "processing" ? `${cents(amountCents)} will be debited from your account. Direct debits usually clear in 2 to 4 business days; your deal updates when it does.`
            : "Your card was declined and no money was taken. You can try again with another card or by direct debit."}</span>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Pay a deposit" eyebrow={`${deal.vehicle?.title ?? "Your vehicle"} · ${deal.dealer_name}`} onClose={onClose}
      footer={intent ? <><button className="apx-btn apx-btn--ghost" onClick={onClose}>Cancel</button><button className="apx-btn apx-btn--good" disabled={store.busy === "pay"} onClick={() => void pay()}><i className="ti ti-lock" aria-hidden="true" />Pay {cents(amountCents)}</button></>
        : <><button className="apx-btn apx-btn--ghost" onClick={onClose}>Cancel</button><button className="apx-btn" disabled={store.busy === "deposit"} onClick={() => void start()}>Continue to secure payment <i className="ti ti-arrow-right" aria-hidden="true" /></button></>}>
      {!intent ? <>
        <div className="apx-grid2">
          <div className="apx-field"><label htmlFor="dp-amt">Deposit amount ($)</label>
            <input id="dp-amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} />
            <span className="apx-help">$100 to {cents(cap)}. Suggested 10% of the vehicle price.</span></div>
          <div className="apx-field"><span className="apx-label">Package after trade-in</span><b style={{ fontSize: 16, marginTop: 4 }}>{cents(deal.summary.net_cents)}</b><span className="apx-help">The deposit comes off what's left to pay at settlement.</span></div>
        </div>
        <div className="apx-label" style={{ marginTop: 12 }}>Pay by</div>
        <div className="apx-grid2" style={{ marginTop: 6 }} role="radiogroup" aria-label="Payment method">
          {([["card", "ti-credit-card", "Credit or debit card", "Visa, Mastercard or Amex. Paid instantly."], ["becs_debit", "ti-building-bank", "Direct debit", "From your Australian bank account (BECS). Clears in 2 to 4 business days."]] as const).map(([k, icon, label, hint]) => (
            <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => setMethod(k)} className="apx-card apx-pad"
              style={{ textAlign: "left", cursor: "pointer", borderColor: method === k ? "#7459EB" : undefined, background: method === k ? "#F7F4FF" : undefined }}>
              <i className={`ti ${icon}`} style={{ color: "#6648E7", fontSize: 17 }} aria-hidden="true" />
              <b style={{ display: "block", marginTop: 4 }}>{label}</b><span className="apx-help">{hint}</span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 12 }}><AnikaNote>Your deposit is held under {deal.dealer_name}'s deposit terms in the offer you accepted. If finance isn't approved, ask Sarah or the dealer about a refund before you pay; refunds go back through the same payment provider.</AnikaNote></div>
      </> : intent.provider === "sandbox" ? (
        <div className="apx-card apx-pad" style={{ background: "#FBFBFE" }}>
          <div className="apx-between"><b>Secure payment</b><span className="apx-pill apx-pill--warn">Sandbox · no real money</span></div>
          <p className="apx-help" style={{ margin: "6px 0 10px" }}>In the live dashboard this panel is the payment provider's own secure form; card and bank details never reach Lumio or AutoPass. The preview uses test instruments only.</p>
          {method === "card" ? <>
            <label className="apx-row" style={{ cursor: "pointer" }}><input type="radio" checked={sandboxCard === "ok"} onChange={() => setSandboxCard("ok")} />Test Visa •••• 4242 (payment succeeds)</label>
            <label className="apx-row" style={{ cursor: "pointer", marginTop: 6 }}><input type="radio" checked={sandboxCard === "declined"} onChange={() => setSandboxCard("declined")} />Test card •••• 0002 (card declined)</label>
          </> : <>
            <div className="apx-note"><i className="ti ti-building-bank" aria-hidden="true" /><span>Test account · BSB 000-000 · account ending 3456</span></div>
            <label className="apx-row" style={{ cursor: "pointer", marginTop: 8, alignItems: "flex-start" }}>
              <input type="checkbox" checked={ddr} onChange={() => setDdr(!ddr)} />
              <span className="apx-help" style={{ color: "#334155" }}>I authorise a once-off debit of {cents(amountCents)} under the Direct Debit Request service agreement.</span>
            </label>
          </>}
        </div>
      ) : (
        <div>
          <div ref={mountRef} />
          {method === "becs_debit" && <label className="apx-row" style={{ marginTop: 8, alignItems: "flex-start" }}><input type="checkbox" checked={ddr} onChange={() => setDdr(!ddr)} /><span className="apx-help">I accept the Direct Debit Request service agreement shown above.</span></label>}
        </div>
      )}
      <div style={{ marginTop: 10 }}><ErrorNote text={error} /></div>
    </Sheet>
  );
}
