/** Anika's picks for this member: adjustable budget and priorities, explained reasons and watch-outs. */
import { useMemo, useState } from "react";
import type { Vehicle } from "@/features/marketplace/types";
import { getVehicleImage } from "@/features/marketplace/data/imageMap";
import { DEFAULT_PROFILE, PRIORITIES, recommend, type Priority } from "../anikaRecommend";
import { Styles, dollars } from "./common";

export function AnikaPicks({ vehicles, onDetail, onBroker }: { vehicles: Vehicle[]; onDetail: (v: Vehicle) => void; onBroker: (v: Vehicle) => void }) {
  const [budget, setBudget] = useState(DEFAULT_PROFILE.budget);
  const [priorities, setPriorities] = useState<Priority[]>(DEFAULT_PROFILE.priorities);
  const picks = useMemo(() => recommend(vehicles, { ...DEFAULT_PROFILE, budget, priorities }), [vehicles, budget, priorities]);
  const toggle = (p: Priority) => setPriorities((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  return (
    <section className="apx apx-card apx-pad" style={{ marginBottom: 16, background: "linear-gradient(120deg,#FFFFFF,#F7F4FF)" }} aria-labelledby="anika-picks-title">
      <Styles />
      <div className="apx-between">
        <div className="apx-row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
          <span className="apx-anika-mark" style={{ width: 30, height: 30, flexBasis: 30, fontSize: 15 }} aria-hidden="true"><i className="ti ti-sparkles" /></span>
          <div>
            <h3 id="anika-picks-title" className="apx-h">Anika's picks for you</h3>
            <p className="apx-sub">Ranked from live AutoPass stock against your budget and what matters to you. Change either and the picks update.</p>
          </div>
        </div>
        <div className="apx-field" style={{ minWidth: 220 }}>
          <label htmlFor="ap-budget">Drive-away budget: <b>{dollars(budget)}</b></label>
          <input id="ap-budget" type="range" min={30000} max={130000} step={2500} value={budget} onChange={(e) => setBudget(Number(e.target.value))} style={{ minHeight: 0, padding: 0, border: 0 }} />
        </div>
      </div>
      <div className="apx-row" style={{ marginTop: 10 }} role="group" aria-label="What matters to you">
        {PRIORITIES.map((p) => (
          <button key={p.key} type="button" className="apx-chip" aria-pressed={priorities.includes(p.key)} onClick={() => toggle(p.key)}>
            <i className={`ti ${p.icon}`} aria-hidden="true" />{p.label}
          </button>
        ))}
      </div>
      {picks.length === 0 ? (
        <p className="apx-sub" style={{ marginTop: 12 }}>Nothing live fits that budget yet. Try raising it, or use <b>Find me a vehicle</b> so dealers can source one.</p>
      ) : (
        <div className="apx-grid3" style={{ marginTop: 12 }}>
          {picks.map((r, i) => (
            <article key={r.vehicle.autopass?.id ?? r.vehicle.id} className="apx-card" style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
              <div style={{ position: "relative", height: 120, background: "#F3F4F8" }}>
                <img src={getVehicleImage(r.vehicle)} alt={`${r.vehicle.year} ${r.vehicle.make} ${r.vehicle.model}`} style={{ width: "100%", height: "100%", objectFit: r.vehicle.img.startsWith("tesla_") ? "contain" : "cover" }} />
                <span className="apx-pill" style={{ position: "absolute", left: 8, top: 8, background: "#fff" }}>#{i + 1} · {r.score}% match</span>
                {r.fit === "stretch" && <span className="apx-pill apx-pill--warn" style={{ position: "absolute", right: 8, top: 8 }}>Stretch</span>}
              </div>
              <div className="apx-pad" style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                <div>
                  <b style={{ fontSize: 11.5 }}>{r.vehicle.year} {r.vehicle.make} {r.vehicle.model}</b>
                  <div className="apx-help">{r.vehicle.variant} · {r.vehicle.suburb} {r.vehicle.state}</div>
                </div>
                <div className="apx-row" style={{ justifyContent: "space-between" }}>
                  <b style={{ fontSize: 14 }}>{dollars(r.vehicle.price)}</b>
                  <span className="apx-help">≈ {dollars(r.monthly)}/mo*</span>
                </div>
                <ul className="apx-list" style={{ marginTop: 0 }}>{r.reasons.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul>
                {r.watch.length > 0 && <div className="apx-note apx-note--warn" style={{ padding: "6px 8px" }}><i className="ti ti-eye" aria-hidden="true" /><span>{r.watch.slice(0, 2).join(" ")}</span></div>}
                <div className="apx-row" style={{ marginTop: "auto", paddingTop: 4 }}>
                  <button className="apx-btn apx-btn--ghost apx-btn--sm" onClick={() => onDetail(r.vehicle)}>View details</button>
                  <button className="apx-btn apx-btn--sm" onClick={() => onBroker(r.vehicle)}><i className="ti ti-send" aria-hidden="true" />Send to Sarah</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="apx-help" style={{ marginTop: 10 }}>*Estimate at 7.29% p.a. over 60 months after a $7,000 deposit. Anika ranks listings from their data and your choices; it doesn't inspect cars or approve finance.</p>
    </section>
  );
}
