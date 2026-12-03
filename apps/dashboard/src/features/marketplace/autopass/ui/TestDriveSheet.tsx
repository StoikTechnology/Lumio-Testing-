/** Book a test drive: opens (or reuses) the deal for this car and moves it to "Test drive requested". */
import { useMemo, useState } from "react";
import type { Vehicle } from "@/features/marketplace/types";
import type { AutopassState } from "../useAutopass";
import { ErrorNote, Sheet, openDealFor } from "./common";

const SLOTS = ["9:00 am", "10:30 am", "12:00 pm", "2:00 pm", "3:30 pm", "5:00 pm"];

export function TestDriveSheet({ vehicle, store, onClose, onBooked }: { vehicle: Vehicle; store: AutopassState; onClose: () => void; onBooked: (dealId: string) => void }) {
  const ap = vehicle.autopass!;
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i + 1); return d; }), []);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState(SLOTS[1]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const existing = openDealFor(store.deals, ap.id);
  const blocked = existing && !["Requested", "Offer accepted"].includes(existing.status);
  const label = days[day].toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });

  const book = async () => {
    const when = `${label} at ${slot}, ${ap.location}${note.trim() ? `. ${note.trim()}` : ""}`;
    const id = await store.run("testdrive", async () => {
      const dealId = existing?.id ?? (await store.api.request({ dealer_org: ap.dealer_org, vehicle_id: ap.id, brief: `I'd like to test drive the ${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant}.`, order_type: "enquiry" })).id;
      await store.api.testDrive(dealId, when);
      return dealId;
    });
    if (id) onBooked(id);
    else setError(store.error || "Could not request the test drive.");
  };

  return (
    <Sheet title="Book a test drive" eyebrow={`${vehicle.year} ${vehicle.make} ${vehicle.model} · ${ap.dealership}`} onClose={onClose}
      footer={<><button className="apx-btn apx-btn--ghost" onClick={onClose}>Cancel</button><button className="apx-btn" disabled={Boolean(blocked) || store.busy === "testdrive"} onClick={() => void book()}><i className="ti ti-steering-wheel" aria-hidden="true" />Request {slot}</button></>}>
      {blocked ? <ErrorNote text={`Your deal on this car is at "${existing!.status}". Message the dealer in My deals to arrange a drive.`} /> : <>
        <div className="apx-label">Day</div>
        <div className="apx-row" style={{ marginTop: 6 }}>
          {days.map((d, i) => <button key={i} type="button" className="apx-chip" aria-pressed={day === i} onClick={() => setDay(i)}>{d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</button>)}
        </div>
        <div className="apx-label" style={{ marginTop: 12 }}>Time</div>
        <div className="apx-row" style={{ marginTop: 6 }}>
          {SLOTS.map((s) => <button key={s} type="button" className="apx-chip" aria-pressed={slot === s} onClick={() => setSlot(s)}>{s}</button>)}
        </div>
        <div className="apx-field" style={{ marginTop: 12 }}><label htmlFor="td-note">Note for the dealer (optional)</label><input id="td-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. we'll bring a child seat to check the fit" /></div>
        <div className="apx-note" style={{ marginTop: 12 }}><i className="ti ti-map-pin" aria-hidden="true" /><span>At {ap.dealership}, {ap.location}. The salesperson confirms the time in your deal conversation.</span></div>
        <div style={{ marginTop: 10 }}><ErrorNote text={error} /></div>
      </>}
    </Sheet>
  );
}
