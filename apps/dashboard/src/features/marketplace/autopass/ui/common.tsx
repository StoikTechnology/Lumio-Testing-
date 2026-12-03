import { useEffect, type ReactNode } from "react";
import type { ApDeal } from "../types";
import { APX_CSS } from "./styles";

export const cents = (c: number | null | undefined) =>
  ((c ?? 0) / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
export const dollars = (d: number) => d.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
export const when = (unix: number) =>
  new Date(unix * 1000).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Loan payout on the trade-in, read from the customer's own trade-in details ("payout about $43,090"). */
export function tradePayoutCents(tradeText: string) {
  const m = tradeText.match(/payout about \$([\d,]+)/i);
  return m ? Number(m[1].replace(/,/g, "")) * 100 : 0;
}

/** The customer's open deal on a listed vehicle, if any. */
export function openDealFor(deals: ApDeal[], vehicleId?: string) {
  return vehicleId ? deals.find((d) => d.vehicle_id === vehicleId && !["Cancelled", "Completed"].includes(d.status)) : undefined;
}

export function Styles() {
  return <style>{APX_CSS}</style>;
}

export function Sheet({ title, eyebrow, onClose, children, wide, footer }: { title: string; eyebrow?: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="apx apx-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Styles />
      <section className={`apx-modal ${wide ? "apx-modal--wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="apx-between" style={{ marginBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            {eyebrow && <div className="apx-eyebrow">{eyebrow}</div>}
            <h3 className="apx-h" style={{ fontSize: 15, marginTop: 3 }}>{title}</h3>
          </div>
          <button type="button" className="apx-btn apx-btn--quiet apx-btn--sm" onClick={onClose} aria-label="Close"><i className="ti ti-x" aria-hidden="true" /></button>
        </div>
        {children}
        {footer && <div className="apx-row" style={{ justifyContent: "flex-end", marginTop: 14 }}>{footer}</div>}
      </section>
    </div>
  );
}

export function AnikaNote({ title = "ANIKA", children }: { title?: string; children: ReactNode }) {
  return (
    <div className="apx-note apx-note--anika">
      <span className="apx-anika-mark" aria-hidden="true"><i className="ti ti-sparkles" /></span>
      <span><b style={{ display: "block", color: "#6D28D9", fontSize: 8.5, letterSpacing: ".05em" }}>{title}</b>{children}</span>
    </div>
  );
}

export function ErrorNote({ text }: { text: string }) {
  return text ? <div className="apx-note apx-note--warn" role="alert"><i className="ti ti-alert-triangle" aria-hidden="true" /><span>{text}</span></div> : null;
}
