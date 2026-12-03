import { useMemo, useState } from "react";
import { useAutopass } from "@/features/marketplace/autopass/useAutopass";
import { AnikaPicks } from "@/features/marketplace/autopass/ui/AnikaPicks";
import { RequestSheet, type RequestIntent } from "@/features/marketplace/autopass/ui/RequestSheet";
import { TestDriveSheet } from "@/features/marketplace/autopass/ui/TestDriveSheet";
import { BrokerSheet } from "@/features/marketplace/autopass/ui/BrokerSheet";
import { FindVehicleSection } from "@/features/marketplace/autopass/ui/FindVehicleSection";
import { DealsSection, pendingOffers } from "@/features/marketplace/autopass/ui/DealsSection";
import type { FindPrefill } from "@/features/marketplace/components/BuildVehicleSection";
import { C } from "@/shared/constants/theme";
import { fmt } from "@/shared/lib/format";
import { useViewport } from "@/shared/hooks/useViewport";
import { calcWeekly, fmtW } from "@/features/marketplace/utils";
import { CUSTOMER } from "@/features/marketplace/constants";
import AnalystBanner from "@/features/marketplace/components/AnalystBanner";
import { FEATURED_VEHICLE_CONFIG } from "@/features/marketplace/data/featuredVehicles";
import DetailModal from "@/features/marketplace/modals/DetailModal";
import FinanceModal from "@/features/marketplace/modals/FinanceModal";
import { Vehicle } from "@/features/marketplace/types";
import MarketplaceSection from "@/features/marketplace/components/MarketplaceSection";
import BuildVehicleSection from "@/features/marketplace/components/BuildVehicleSection";

export default function MarketplacePage() {
  const { isMobile } = useViewport();
  const store = useAutopass();
  const VEHICLES = store.vehicles;
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [condFilter, setCondFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [minPrice, setMinPrice] = useState(10000);
  const [maxPrice, setMaxPrice] = useState(250000);
  const [seriesFilter, setSeriesFilter] = useState("");
  const [versionFilter, setVersionFilter] = useState("");
  const [selectedShowroom, setSelectedShowroom] = useState("");
  const [budgetOnly, setBudgetOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("anika");
  const [detailV, setDetailV] = useState<Vehicle | null>(null);
  const [financeV, setFinanceV] = useState<Vehicle | null>(null);
  const [brokerV, setBrokerV] = useState<Vehicle | null>(null);
  const [testDriveV, setTestDriveV] = useState<Vehicle | null>(null);
  const [requestV, setRequestV] = useState<{ v: Vehicle; intent: RequestIntent } | null>(null);
  const [focusDeal, setFocusDeal] = useState<string | null>(null);
  const [findPrefill, setFindPrefill] = useState<FindPrefill | null>(null);
  const [showAnalyst, setShowAnalyst] = useState(false);
  const [activeTab, setActiveTab] = useState<"marketplace" | "build" | "find" | "offers">("marketplace");
  const openDeal = (id: string | null) => {
    setDetailV(null);
    setFinanceV(null);
    setFocusDeal(id);
    setActiveTab("offers");
  };
  const newOffers = store.deals.reduce((n, d) => n + pendingOffers(d), 0);
  const makes = [...new Set(VEHICLES.map((v) => v.make))].sort();
  const models = make
    ? [
        ...new Set(VEHICLES.filter((v) => v.make === make).map((v) => v.model)),
      ].sort()
    : [];
  const years = [...new Set(VEHICLES.map((v) => String(v.year)))].sort(
    (a: string, b: string) => Number(b) - Number(a),
  );
  const states = ["NSW", "VIC", "QLD", "WA", "SA", "TAS"];
  const conds = [
    { k: "new", l: "New" },
    { k: "demo", l: "Demo" },
    { k: "cert", l: "Certified" },
    { k: "used", l: "Used" },
  ];

  const filtered = useMemo(() => {
    let list = VEHICLES.filter((v) => {
      if (search) {
        const q = search.toLowerCase();
        if (
          !`${v.make} ${v.model} ${v.variant} ${v.fuel} ${v.body} ${v.category.join(" ")} ${v.suburb} ${v.state}`
            .toLowerCase()
            .includes(q)
        )
          return false;
      }
      if (make && v.make !== make) return false;
      if (model && v.model !== model) return false;
      if (year && String(v.year) !== year) return false;
      if (condFilter && v.badge !== condFilter) return false;
      if (stateFilter && v.state !== stateFilter) return false;
      if (seriesFilter && !`${v.model} ${v.variant}`.toLowerCase().includes(seriesFilter.toLowerCase())) return false;
      if (versionFilter && !v.variant.toLowerCase().includes(versionFilter.toLowerCase())) return false;
      if (v.price < minPrice) return false;
      if (maxPrice < 250000 && v.price > maxPrice) return false;
      if (selectedShowroom === "electric" && !["Electric", "PHEV"].includes(v.fuel)) return false;
      if (selectedShowroom === "family" && !v.category.some((category) => ["SUV", "4x4"].includes(category))) return false;
      if (selectedShowroom === "luxury" && v.origin !== "European" && v.price < 100000) return false;
      if (selectedShowroom === "tradie" && !v.category.some((category) => ["Ute", "4x4"].includes(category))) return false;
      return !(
        budgetOnly &&
        calcWeekly(v.price, 10000, v.finance.rate, 60, v.finance.balloon) >
          CUSTOMER.weeklyBudget
      );
    });
    if (sortBy === "anika")
      list = list.sort((a, b) => b.anikaScore - a.anikaScore);
    if (sortBy === "weekly_asc")
      list = list.sort(
        (a, b) =>
          calcWeekly(a.price, 10000, a.finance.rate, 60, a.finance.balloon) -
          calcWeekly(b.price, 10000, b.finance.rate, 60, b.finance.balloon),
      );
    if (sortBy === "price_asc") list = list.sort((a, b) => a.price - b.price);
    if (sortBy === "price_desc") list = list.sort((a, b) => b.price - a.price);
    if (sortBy === "newest") list = list.sort((a, b) => a.days - b.days);
    return list;
  }, [
    search,
    make,
    model,
    year,
    condFilter,
    stateFilter,
    minPrice,
    maxPrice,
    seriesFilter,
    versionFilter,
    selectedShowroom,
    budgetOnly,
    sortBy,
    VEHICLES,
  ]);

  const clearAll = () => {
    setMake("");
    setModel("");
    setYear("");
    setCondFilter("");
    setStateFilter("");
    setMinPrice(10000);
    setMaxPrice(250000);
    setSeriesFilter("");
    setVersionFilter("");
    setSelectedShowroom("");
    setBudgetOnly(false);
    setSearch("");
  };
  const openFinance = (vehicle: Vehicle) => {
    setDetailV(null);
    setFinanceV(vehicle);
  };
  const openApply = (vehicle: Vehicle) => {
    setDetailV(null);
    setFinanceV(null);
    setBrokerV(vehicle);
  };
  const openTestDrive = (vehicle: Vehicle) => {
    setDetailV(null);
    setTestDriveV(vehicle);
  };
  const openDeposit = (vehicle: Vehicle) => {
    setDetailV(null);
    setRequestV({ v: vehicle, intent: "reserve" });
  };
  const openEnquire = (vehicle: Vehicle) => {
    setDetailV(null);
    setRequestV({ v: vehicle, intent: "question" });
  };

  const withinCount = filtered.filter(
    (v) =>
      calcWeekly(v.price, 10000, v.finance.rate, 60, v.finance.balloon) <=
      CUSTOMER.weeklyBudget,
  ).length;

  const featuredVehicles = FEATURED_VEHICLE_CONFIG.slice()
    .sort((a, b) => a.priority - b.priority)
    .map((item) => VEHICLES.find((vehicle) => vehicle.id === item.vehicleId))
    .filter((vehicle): vehicle is Vehicle => Boolean(vehicle));

  return (
    <div
      style={{
        background: C.bg,
        minHeight: "100%",
        fontFamily: "'Inter',sans-serif",
      }}
    >
      {/* ── Anika pre-approval hero banner ───────────────────────────────── */}
      <div
        style={{
          background: "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
          border: `1px solid ${C.lv2}`,
          borderRadius: 14,
          padding: "16px 18px",
          marginBottom: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: 13,
                fontWeight: 700,
                color: C.t1,
                marginBottom: 2,
              }}
            >
              Anika AI estimate: borrowing power up to{" "}
              <span style={{ color: C.suc }}>
                {fmt(CUSTOMER.approvedAmount)}
              </span>{" "}
              ·{" "}
              <span style={{ color: C.rp }}>{fmtW(CUSTOMER.weeklyBudget)}</span>{" "}
              weekly budget
            </div>
            <div style={{ fontSize: 10, color: C.t3 }}>
              {withinCount} of {filtered.length} listings fall within your estimated weekly budget. Check each listing for PPSR, safety and service history details.
            </div>
            <div style={{ fontSize: 9.5, color: store.error && !store.ready ? C.warn : "#0B7A55", marginTop: 5, display: "flex", alignItems: "center", gap: 5, fontWeight: 700 }}>
              <i className={`ti ${store.ready ? "ti-plug-connected" : "ti-loader"}`} style={{ fontSize: 11 }} />
              {store.ready
                ? `Connected to AutoPass · ${store.stock.length} live vehicles from ${store.dealers.length} dealers${store.api.mode === "preview" ? " · preview data" : ""}`
                : store.error || "Connecting to AutoPass…"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 7, flexShrink: 0 }}>
            <button
              onClick={() => setBudgetOnly(!budgetOnly)}
              style={{
                padding: "7px 13px",
                borderRadius: 8,
                border: `1.5px solid ${budgetOnly ? C.sucB : C.lv2}`,
                background: budgetOnly ? C.sucBg : C.lvL,
                color: budgetOnly ? C.suc : C.rp,
                fontSize: 10,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "inherit",
                display: "flex",
                alignItems: "center",
                gap: 4,
                whiteSpace: "nowrap",
              }}
            >
              <i
                className={`ti ${budgetOnly ? "ti-circle-check" : "ti-sparkles"}`}
                style={{ fontSize: 11 }}
              />
              {budgetOnly ? "Budget: ON" : "Within budget only"}
            </button>
            <button
              onClick={() => setShowAnalyst(!showAnalyst)}
              style={{
                padding: "7px 13px",
                borderRadius: 8,
                border: `1.5px solid ${showAnalyst ? C.lv2 : C.border2}`,
                background: showAnalyst ? C.lvL : "#fff",
                color: showAnalyst ? C.rp : C.t3,
                fontSize: 10,
                fontWeight: 600,
                cursor: "pointer",
                fontFamily: "inherit",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg,#0369A1,#38BDF8)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 7,
                  fontWeight: 700,
                  color: "#fff",
                  flexShrink: 0,
                }}
              >
                SA
              </div>
              My Analyst
            </button>
          </div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)",
          gap: 8,
          background: "#fff",
          border: `1px solid ${C.border}`,
          borderRadius: 14,
          padding: 6,
          marginBottom: 16,
        }}
      >
        {[
          { k: "marketplace", l: "Showroom", icon: "ti-layout-grid" },
          { k: "build", l: "Build My Vehicle", icon: "ti-car" },
          { k: "find", l: "Find me a vehicle", icon: "ti-search" },
          { k: "offers", l: newOffers ? `My deals · ${newOffers} new` : "My deals", icon: "ti-arrows-exchange" },
        ].map((tab) => {
          const active = activeTab === tab.k;

          return (
            <button
              key={tab.k}
              onClick={() => setActiveTab(tab.k as "marketplace" | "build" | "find" | "offers")}
              style={{
                border: "none",
                borderRadius: 11,
                padding: "12px 10px",
                background: active
                  ? "linear-gradient(135deg,#7C3AED,#A855F7)"
                  : "transparent",
                color: active ? "#fff" : C.t3,
                fontFamily: "inherit",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 7,
                boxShadow: active
                  ? "0 12px 28px rgba(91,33,182,.22)"
                  : "none",
              }}
            >
              <i className={`ti ${tab.icon}`} style={{ fontSize: 15 }} />
              {tab.l}
            </button>
          );
        })}
      </div>

      {/* Analyst banner */}
      {showAnalyst && <AnalystBanner onClose={() => setShowAnalyst(false)} />}

      {activeTab === "marketplace" && store.ready && (
        <AnikaPicks vehicles={VEHICLES} onDetail={setDetailV} onBroker={(v) => setBrokerV(v)} />
      )}
      {activeTab === "marketplace" ? (
        <MarketplaceSection
          isMobile={isMobile}
          featuredVehicles={featuredVehicles}
          filtered={filtered}
          withinCount={withinCount}
          search={search}
          setSearch={setSearch}
          make={make}
          setMake={(value: string) => {
            setMake(value);
            setModel("");
          }}
          model={model}
          setModel={setModel}
          year={year}
          setYear={setYear}
          condFilter={condFilter}
          setCondFilter={setCondFilter}
          stateFilter={stateFilter}
          setStateFilter={setStateFilter}
          minPrice={minPrice}
          setMinPrice={setMinPrice}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          seriesFilter={seriesFilter}
          setSeriesFilter={setSeriesFilter}
          versionFilter={versionFilter}
          setVersionFilter={setVersionFilter}
          selectedShowroom={selectedShowroom}
          setSelectedShowroom={setSelectedShowroom}
          sortBy={sortBy}
          setSortBy={setSortBy}
          makes={makes}
          models={models}
          years={years}
          states={states}
          conds={conds}
          clearAll={clearAll}
          onDetail={setDetailV}
          onFinance={(vehicle) => {
            setDetailV(null);
            setFinanceV(vehicle);
          }}
        />
      ) : activeTab === "build" ? (
        <BuildVehicleSection
          onFindVehicle={(prefill) => { setFindPrefill(prefill ?? null); setActiveTab("find"); }}
          onOpenDeal={(id) => openDeal(id)}
        />
      ) : activeTab === "find" ? (
        <FindVehicleSection store={store} prefill={findPrefill} onSent={(id) => openDeal(id)} />
      ) : (
        <DealsSection store={store} focusId={focusDeal} onFocus={setFocusDeal} />
      )}

      {/* Modals */}
      {detailV && (
        <DetailModal
          vehicle={detailV}
          onClose={() => setDetailV(null)}
          onFinance={openFinance}
          onTestDrive={openTestDrive}
          onDeposit={openDeposit}
          onApply={openApply}
          onEnquire={openEnquire}
          store={store}
          onOpenDeal={(id) => openDeal(id)}
        />
      )}
      {financeV && (
        <FinanceModal
          vehicle={financeV}
          onClose={() => setFinanceV(null)}
          onApply={openApply}
        />
      )}
      {brokerV && (
        <BrokerSheet store={store} vehicle={brokerV} onClose={() => setBrokerV(null)} onDone={(id) => { setBrokerV(null); openDeal(id); }} />
      )}
      {testDriveV && (
        <TestDriveSheet vehicle={testDriveV} store={store} onClose={() => setTestDriveV(null)} onBooked={(id) => { setTestDriveV(null); openDeal(id); }} />
      )}
      {requestV && (
        <RequestSheet vehicle={requestV.v} store={store} initialIntent={requestV.intent} onClose={() => setRequestV(null)} onSent={(id) => { setRequestV(null); openDeal(id); }} />
      )}
    </div>
  );
}
