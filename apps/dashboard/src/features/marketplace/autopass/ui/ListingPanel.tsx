/** AutoPass listing facts inside the vehicle detail view: location, identifiers, evidence and Anika's price check. */
import { useEffect, useState } from "react";
import type { Vehicle } from "@/features/marketplace/types";
import type { ApInsight } from "../types";
import type { AutopassState } from "../useAutopass";
import { AnikaNote, Styles, openDealFor } from "./common";

const DOC_LABEL: Record<string, { label: string; icon: string }> = {
  logbook: { label: "Service logbook", icon: "ti-notebook" },
  ppsr: { label: "PPSR search certificate", icon: "ti-shield-check" },
  damage: { label: "Damage history report", icon: "ti-car-crash" },
  inspection: { label: "Pre-sale inspection", icon: "ti-clipboard-check" },
  warranty: { label: "Manufacturer warranty", icon: "ti-certificate" },
  document: { label: "Document", icon: "ti-file" },
  photo: { label: "Photo", icon: "ti-photo" },
};
/** Approximate road distance from Brisbane by state, for orientation only. */
const FROM_BRISBANE: Record<string, string> = { QLD: "in Queensland", NSW: "about 900 km by road from Brisbane (Sydney area)", VIC: "about 1,700 km from Brisbane", SA: "about 2,000 km from Brisbane", WA: "about 4,300 km from Brisbane", TAS: "interstate by sea" };

export function ListingPanel({ vehicle, store, onOpenDeal }: { vehicle: Vehicle; store: AutopassState; onOpenDeal: (id: string) => void }) {
  const ap = vehicle.autopass;
  const [insight, setInsight] = useState<ApInsight | null>(null);
  useEffect(() => {
    if (ap) store.api.insight(ap.id).then(setInsight).catch(() => setInsight(null));
  }, [ap, store.api]);
  if (!ap) return null;
  const deal = openDealFor(store.deals, ap.id);
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${ap.dealership} ${ap.location}`)}`;
  const rank = insight?.anika_ai.asking_price_rank;
  const comps = insight?.anika_ai.comparable_count ?? 0;

  return (
    <div className="apx" style={{ display: "grid", gap: 10, marginBottom: 12 }}>
      <Styles />
      {deal && (
        <div className="apx-note apx-note--good" style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span><i className="ti ti-messages" aria-hidden="true" /> You have an open deal on this car: <b>{deal.status}</b></span>
          <button className="apx-btn apx-btn--sm" onClick={() => onOpenDeal(deal.id)}>Open in My deals</button>
        </div>
      )}
      <div className="apx-card apx-pad">
        <div className="apx-between">
          <div>
            <div className="apx-eyebrow">Listed on AutoPass</div>
            <b style={{ display: "block", marginTop: 3, fontSize: 11.5 }}>{ap.dealership}</b>
            <span className="apx-sub"><i className="ti ti-map-pin" aria-hidden="true" /> {ap.location} · {FROM_BRISBANE[vehicle.state] ?? ""}</span>
          </div>
          <a className="apx-btn apx-btn--ghost apx-btn--sm" href={maps} target="_blank" rel="noreferrer"><i className="ti ti-map-2" aria-hidden="true" />View on map</a>
        </div>
        <dl className="apx-dl" style={{ marginTop: 10 }}>
          <div><dt>Condition</dt><dd>{ap.condition}</dd></div>
          <div><dt>Odometer</dt><dd>{ap.odometer.toLocaleString()} km</dd></div>
          <div><dt>VIN</dt><dd>{ap.vin}</dd></div>
          <div><dt>Registration</dt><dd>{ap.rego || "Unregistered (new)"}</dd></div>
          <div><dt>Engine</dt><dd>{ap.engine || "Not listed"}</dd></div>
          <div><dt>Fuel</dt><dd>{ap.fuel}{ap.efficiency ? ` · ${ap.efficiency}` : ""}</dd></div>
        </dl>
      </div>
      <div className="apx-card apx-pad">
        <div className="apx-between"><b>Documents from the dealer</b><span className="apx-help">{ap.documents.length} on file</span></div>
        <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0", display: "grid", gap: 6 }}>
          {ap.documents.map((d) => {
            const cat = d.name.split(":")[0];
            const meta = DOC_LABEL[cat] ?? DOC_LABEL.document;
            return (
              <li key={d.id} className="apx-row" style={{ justifyContent: "space-between" }}>
                <span className="apx-row"><i className={`ti ${meta.icon}`} style={{ color: "#6648E7" }} aria-hidden="true" />{meta.label}</span>
                <span className={`apx-pill ${d.state === "clean" ? "apx-pill--good" : "apx-pill--warn"}`}>{d.state === "clean" ? "Available" : "Being scanned"}</span>
              </li>
            );
          })}
        </ul>
        <p className="apx-help" style={{ marginTop: 8 }}>Open a deal to download them. Lumio checks that documents are present; it doesn't certify PPSR clearance or accident history.</p>
      </div>
      {insight && (
        <AnikaNote title="ANIKA · PRICE CHECK">
          {comps > 1 ? `This is the ${rank === 1 ? "lowest" : `number ${rank}`} asking price of ${comps} ${vehicle.make} ${vehicle.model}s live on AutoPass. Year, kilometres and variant aren't adjusted, so compare the details too.`
            : `It's the only ${vehicle.make} ${vehicle.model} live on AutoPass right now, so there's no like-for-like price to compare.`}{" "}
          {insight.anika_ai.next_action}
        </AnikaNote>
      )}
    </div>
  );
}
