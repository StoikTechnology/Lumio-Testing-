import { ChangeEvent } from "react";
import { C } from "@/shared/constants/theme";
import { fmt } from "@/shared/lib/format";
import { calcWeekly, fmtW } from "@/features/marketplace/utils";
import { CUSTOMER } from "@/features/marketplace/constants";
import MkPill from "@/features/marketplace/components/MKPill";
import VehicleCard from "@/features/marketplace/components/VehicleCard";
import FeaturedVehicleCarousel from "@/features/marketplace/components/FeaturedVehicleCarousel";
import { Vehicle } from "@/features/marketplace/types";
import { brandLogos } from "@/features/marketplace/data/vehicleLogos";

interface MarketplaceSectionProps {
  isMobile: boolean;
  featuredVehicles: Vehicle[];
  filtered: Vehicle[];
  withinCount: number;

  search: string;
  setSearch: (value: string) => void;

  make: string;
  setMake: (value: string) => void;
  model: string;
  setModel: (value: string) => void;
  year: string;
  setYear: (value: string) => void;

  condFilter: string;
  setCondFilter: (value: string) => void;
  stateFilter: string;
  setStateFilter: (value: string) => void;

  minPrice: number;
  setMinPrice: (value: number) => void;

  maxPrice: number;
  setMaxPrice: (value: number) => void;
  seriesFilter: string;
  setSeriesFilter: (value: string) => void;
  versionFilter: string;
  setVersionFilter: (value: string) => void;
  selectedShowroom: string;
  setSelectedShowroom: (value: string) => void;
  sortBy: string;
  setSortBy: (value: string) => void;

  makes: string[];
  models: string[];
  years: string[];
  states: string[];
  conds: { k: string; l: string }[];

  clearAll: () => void;
  onDetail: (vehicle: Vehicle) => void;
  onFinance: (vehicle: Vehicle) => void;
}

export default function MarketplaceSection({
  isMobile,
  featuredVehicles,
  filtered,
  withinCount,
  search,
  setSearch,
  make,
  setMake,
  model,
  setModel,
  year,
  setYear,
  condFilter,
  setCondFilter,
  stateFilter,
  setStateFilter,
  minPrice,
  setMinPrice,
  maxPrice,
  setMaxPrice,
  seriesFilter,
  setSeriesFilter,
  versionFilter,
  setVersionFilter,
  selectedShowroom,
  setSelectedShowroom,
  sortBy,
  setSortBy,
  makes,
  models,
  years,
  states,
  conds,
  clearAll,
  onDetail,
  onFinance,
}: MarketplaceSectionProps) {
  return (
    <>
      {/* ── Featured vehicles carousel ───────────────────────────────────── */}
      {featuredVehicles.length > 0 && (
        <FeaturedVehicleCarousel
          vehicles={featuredVehicles}
          onSelect={onDetail}
          onBrowseAll={clearAll}
        />
      )}

      <section style={{ background: "linear-gradient(140deg,#101735,#21144F 65%,#362070)", borderRadius: 18, padding: isMobile ? 14 : 20, marginBottom: 14, color: "#fff", boxShadow: "0 18px 38px rgba(24,17,67,.2)" }} aria-labelledby="anika-showroom-title">
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div><div style={{ color: "#C4B5FD", fontSize: 9, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase" }}>Anika AI virtual showroom</div><h2 id="anika-showroom-title" style={{ margin: "5px 0 0", fontFamily: "'Sora',sans-serif", fontSize: 18, lineHeight: 1.25, fontWeight: 750 }}>Choose a showroom to explore</h2><p style={{ margin: "5px 0 0", color: "#D4D8EA", fontSize: 11 }}>Browse by the way you drive, then refine by make and specification.</p></div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 10px", border: "1px solid rgba(255,255,255,.18)", borderRadius: 999, color: "#EAE7FF", fontSize: 10, background: "rgba(255,255,255,.08)" }}><i className="ti ti-sparkles" aria-hidden="true" /> Guided by Anika</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 9 }}>
          {[
            { id: "electric", name: "Electric showroom", sub: "EVs and plug in hybrids", icon: "ti-bolt-electric" },
            { id: "family", name: "Family & adventure", sub: "SUVs and capable 4x4s", icon: "ti-users-group" },
            { id: "luxury", name: "Luxury & exotic", sub: "Premium and European vehicles", icon: "ti-diamond" },
            { id: "tradie", name: "Tradie showroom", sub: "Utes and work ready 4x4s", icon: "ti-tool" },
          ].map((room) => <button key={room.id} type="button" aria-pressed={selectedShowroom === room.id} onClick={() => setSelectedShowroom(selectedShowroom === room.id ? "" : room.id)} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 68, textAlign: "left", padding: isMobile ? 10 : 12, borderRadius: 14, border: selectedShowroom === room.id ? "1px solid #C4B5FD" : "1px solid rgba(255,255,255,.15)", background: selectedShowroom === room.id ? "rgba(167,139,250,.22)" : "rgba(255,255,255,.07)", color: "#fff", cursor: "pointer", boxShadow: selectedShowroom === room.id ? "inset 0 0 0 1px rgba(196,181,253,.3)" : "none" }}><span style={{ display: "grid", placeItems: "center", width: 34, height: 34, flex: "0 0 34px", borderRadius: 11, background: "rgba(196,181,253,.16)", color: "#DDD6FE", fontSize: 17 }}><i className={`ti ${room.icon}`} aria-hidden="true" /></span><span><strong style={{ display: "block", fontSize: 11, lineHeight: 1.3 }}>{room.name}</strong><span style={{ display: "block", marginTop: 3, color: "#D0D3E4", fontSize: 9, lineHeight: 1.4 }}>{room.sub}</span></span></button>)}
        </div>
        <div style={{ marginTop: 15, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}><strong style={{ fontSize: 10 }}>Browse by brand</strong><span style={{ color: "#D0D3E4", fontSize: 9 }}>Select a make to filter listings</span></div>
          <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 3 }}>
            {Object.entries(brandLogos).map(([brand, logo]) => <button key={brand} type="button" aria-label={`Show ${brand} vehicles`} aria-pressed={make === brand} onClick={() => { setMake(make === brand ? "" : brand); setSelectedShowroom(""); }} style={{ display: "flex", flex: "0 0 auto", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5, width: 70, height: 64, border: make === brand ? "1px solid #C4B5FD" : "1px solid rgba(255,255,255,.16)", borderRadius: 12, background: make === brand ? "#F5F3FF" : "rgba(255,255,255,.96)", color: "#35334A", cursor: "pointer" }}><img src={logo} alt="" aria-hidden="true" style={{ width: 37, height: 24, objectFit: "contain" }} /><span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 8, fontWeight: 700 }}>{brand}</span></button>)}
          </div>
        </div>
      </section>

      {/* ── Filter bar ───────────────────────────────────────────────────── */}
      <div
        style={{
          background: "#fff",
          border: `1px solid ${C.border}`,
          borderRadius: 14,
          padding: "14px 16px",
          marginBottom: 14,
        }}
      >
        {/* Search */}
        <div style={{ position: "relative", marginBottom: 12 }}>
          <i
            className="ti ti-search"
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              fontSize: 13,
              color: C.t4,
            }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search make, model, feature, suburb…"
            style={{
              width: "100%",
              background: C.bg,
              border: `1.5px solid ${C.border2}`,
              borderRadius: 9,
              padding: "8px 10px 8px 30px",
              fontSize: 12,
              color: C.t1,
              fontFamily: "inherit",
              outline: "none",
            }}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              style={{
                position: "absolute",
                right: 8,
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                color: C.t4,
                fontSize: 16,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </div>

        {/* Make / Model / Year */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(5,minmax(0,1fr))",
            gap: 9,
            marginBottom: 12,
          }}
        >
          {[
            {
              label: "Make",
              val: make,
              set: (vehicle: string) => {
                setMake(vehicle);
                setModel("");
              },
              opts: [
                { v: "", l: "All makes" },
                ...makes.map((m) => ({ v: m, l: m })),
              ],
            },
            {
              label: "Model",
              val: model,
              set: setModel,
              disabled: !make,
              opts: [
                { v: "", l: "All models" },
                ...models.map((m) => ({ v: m, l: m })),
              ],
            },
            {
              label: "Year",
              val: year,
              set: setYear,
              opts: [
                { v: "", l: "All years" },
                ...years.map((y) => ({ v: y, l: y })),
              ],
            },
          ].map((s) => (
            <div key={s.label}>
              <div
                style={{
                  fontSize: 8,
                  color: C.t4,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: ".07em",
                  marginBottom: 4,
                }}
              >
                {s.label}
              </div>
              <select
                value={s.val}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  s.set(e.target.value)
                }
                disabled={s.disabled}
                style={{
                  width: "100%",
                  height: 34,
                  boxSizing: "border-box",
                  background: s.disabled ? "#F9F7FF" : C.lvL,
                  border: `1.5px solid ${C.border2}`,
                  borderRadius: 8,
                  padding: "6px 9px",
                  fontSize: 11,
                  color: s.disabled ? C.t4 : C.t1,
                  fontFamily: "inherit",
                  outline: "none",
                  cursor: s.disabled ? "default" : "pointer",
                }}
              >
                {s.opts.map((o) => (
                  <option key={o.v} value={o.v}>
                    {o.l}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <label style={{ display: "block", minWidth: 0 }}><div style={{ fontSize: 8, color: C.t4, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em", marginBottom: 4 }}>Series</div><input value={seriesFilter} onChange={(e) => setSeriesFilter(e.target.value)} placeholder="Any series" style={{ width: "100%", height: 34, boxSizing: "border-box", background: C.lvL, border: `1.5px solid ${C.border2}`, borderRadius: 8, padding: "6px 9px", fontSize: 11, color: C.t1, fontFamily: "inherit" }} /></label>
          <label style={{ display: "block", minWidth: 0 }}><div style={{ fontSize: 8, color: C.t4, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em", marginBottom: 4 }}>Version</div><input value={versionFilter} onChange={(e) => setVersionFilter(e.target.value)} placeholder="Any version" style={{ width: "100%", height: 34, boxSizing: "border-box", background: C.lvL, border: `1.5px solid ${C.border2}`, borderRadius: 8, padding: "6px 9px", fontSize: 11, color: C.t1, fontFamily: "inherit" }} /></label>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
            gap: isMobile ? 12 : 14,
            marginBottom: 12,
          }}
        >
          {/* Condition */}
          <div>
            <div
              style={{
                fontSize: 8,
                color: C.t4,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".07em",
                marginBottom: 5,
              }}
            >
              Badge / condition
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {conds.map((c) => (
                <MkPill
                  key={c.k}
                  label={c.l}
                  active={condFilter === c.k}
                  onClick={() => setCondFilter(condFilter === c.k ? "" : c.k)}
                />
              ))}
            </div>
          </div>

          {/* State */}
          <div>
            <div
              style={{
                fontSize: 8,
                color: C.t4,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".07em",
                marginBottom: 5,
              }}
            >
              State / location
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {states.map((s) => (
                <MkPill
                  key={s}
                  label={s}
                  active={stateFilter === s}
                  onClick={() => setStateFilter(stateFilter === s ? "" : s)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Price + sort + clear */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "1.15fr 1.15fr 1fr auto", gap: 10, alignItems: "start" }}>
          <label style={{ display: "block", minWidth: 0, fontSize: 8, color: C.t4, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em" }}>Price from<input aria-label="Minimum vehicle price" type="number" min={10000} step={5000} value={minPrice} onChange={(e) => setMinPrice(Math.max(10000, Number(e.target.value) || 10000))} style={{ display: "block", width: "100%", boxSizing: "border-box", height: 34, marginTop: 5, background: C.lvL, border: `1.5px solid ${C.border2}`, borderRadius: 8, padding: "6px 9px", fontSize: 11, color: C.t1 }} /><span style={{ display: "block", marginTop: 3, minHeight: 11, fontSize: 8, fontWeight: 500, letterSpacing: 0, textTransform: "none", color: C.t4 }}>From $10,000</span></label>
          <label style={{ display: "block", minWidth: 0, fontSize: 8, color: C.t4, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em" }}>Price to<input aria-label="Maximum vehicle price" type="number" min={10000} step={5000} value={maxPrice} onChange={(e) => setMaxPrice(Math.max(10000, Number(e.target.value) || 250000))} style={{ display: "block", width: "100%", boxSizing: "border-box", height: 34, marginTop: 5, background: C.lvL, border: `1.5px solid ${C.border2}`, borderRadius: 8, padding: "6px 9px", fontSize: 11, color: C.t1 }} /><span style={{ display: "block", marginTop: 3, minHeight: 11, fontSize: 8, fontWeight: 500, letterSpacing: 0, textTransform: "none", color: C.t4 }}>{maxPrice >= 250000 ? "$250,000+ · no upper limit" : "Up to $250,000+"}</span></label>
          <label style={{ display: "block", minWidth: 0, fontSize: 8, color: C.t4, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em" }}>Sort by<select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ display: "block", width: "100%", boxSizing: "border-box", height: 34, marginTop: 5, background: C.lvL, border: `1.5px solid ${C.lv2}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, color: C.rp, fontFamily: "inherit", outline: "none", cursor: "pointer", fontWeight: 600 }}><option value="anika">Anika score ↓</option><option value="weekly_asc">Weekly: low to high</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="newest">Newest listings</option></select><span style={{ display: "block", marginTop: 3, minHeight: 11, fontSize: 8, color: C.t4 }}>Order your results</span></label>
          <div style={{ display: "grid", gridTemplateRows: "11px 34px 11px", rowGap: 5, minWidth: 0 }}><span aria-hidden="true" style={{ visibility: "hidden", fontSize: 8, lineHeight: "11px" }}>Sort by</span><button onClick={clearAll} style={{ padding: "7px 12px", height: 34, alignSelf: "start", borderRadius: 8, background: "#fff", border: `1.5px solid ${C.border2}`, color: C.t3, fontSize: 10, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>Clear all</button><span aria-hidden="true" style={{ minHeight: 11 }} /></div>
        </div>
      </div>

      {/* Results bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
          flexWrap: "wrap",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 11, color: C.t3 }}>
          <span style={{ fontWeight: 700, color: C.t1 }}>
            {filtered.length}
          </span>{" "}
          vehicles ·{" "}
          <span
            style={{
              color: C.suc,
              fontWeight: 600,
            }}
          >
            {withinCount} within your {fmtW(CUSTOMER.weeklyBudget)} budget
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            background: C.lvL,
            border: `1px solid ${C.lv2}`,
            borderRadius: 7,
            padding: "3px 10px",
            fontSize: 9,
            color: C.rp,
          }}
        >
          <i
            className="ti ti-shield-check"
            style={{ fontSize: 10, color: C.suc }}
          />
          All PPSR clear · 5★ ANCAP · Digital service log
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "50px 20px", color: C.t4 }}>
          <i
            className="ti ti-car-off"
            style={{ fontSize: 32, marginBottom: 10, display: "block" }}
          />
          <div style={{ fontSize: 13, color: C.t3, marginBottom: 4 }}>
            No vehicles match your filters
          </div>
          <button
            onClick={clearAll}
            style={{
              marginTop: 10,
              padding: "7px 18px",
              borderRadius: 8,
              background: C.lvL,
              border: `1px solid ${C.lv2}`,
              color: C.rp,
              fontSize: 11,
              cursor: "pointer",
              fontFamily: "inherit",
              fontWeight: 600,
            }}
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))",
            gap: 14,
            marginBottom: 28,
          }}
        >
          {filtered.map((v) => (
            <VehicleCard
              key={v.id}
              vehicle={v}
              onDetail={onDetail}
              onFinance={onFinance}
            />
          ))}
        </div>
      )}

    </>
  );
}
