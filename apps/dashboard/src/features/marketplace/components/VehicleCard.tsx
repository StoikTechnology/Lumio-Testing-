import { useMemo } from "react";
import { C } from "@/shared/constants/theme";
import { fmt } from "@/shared/lib/format";
import { calcWeekly, fmtN, fmtW } from "@/features/marketplace/utils";
import { CUSTOMER, FUEL_COL, FUEL_IC, MK_BADGE } from "@/features/marketplace/constants";
import { Vehicle } from "@/features/marketplace/types";
import StateBadge from "@/features/marketplace/components/StateBadge";
import { getVehicleLogo } from "@/features/marketplace/data/vehicleLogos";
import { getVehicleImage } from "@/features/marketplace/data/imageMap";

interface VehicleCardProps {
  vehicle: Vehicle;
  onDetail: (vehicle: Vehicle) => void;
  onFinance: (vehicle: Vehicle) => void;
}

export default function VehicleCard({
  vehicle,
  onDetail,
  onFinance,
}: VehicleCardProps) {
  const weekly = useMemo(
    () =>
      calcWeekly(
        vehicle.price,
        10000,
        vehicle.finance.rate,
        60,
        vehicle.finance.balloon,
      ),
    [vehicle],
  );
  const bs = MK_BADGE[vehicle.badge];
  const over = weekly > CUSTOMER.weeklyBudget;
  const brandLogo = getVehicleLogo(vehicle.make);
  const isTransparentVehicle =
    vehicle.img.startsWith("tesla_") || vehicle.img === "myloan";
  return (
    <div
      onClick={() => onDetail(vehicle)}
      style={{
        background: "#fff",
        border: `1.5px solid ${C.border}`,
        borderRadius: 14,
        overflow: "hidden",
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        transition: "box-shadow .2s,border-color .2s,transform .15s",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = C.lv2;
        e.currentTarget.style.boxShadow = "0 8px 24px rgba(91,33,182,.12)";
        e.currentTarget.style.transform = "translateY(-2px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = C.border;
        e.currentTarget.style.boxShadow = "none";
        e.currentTarget.style.transform = "translateY(0)";
      }}
    >
      {/* Image zone */}
      <div
        style={{
          background: "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
          padding: "16px 18px 12px",
          position: "relative",
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 4,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <span
              style={{
                background: bs.bg,
                color: bs.c,
                border: `1px solid ${bs.b}`,
                fontSize: 8,
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: 4,
                letterSpacing: ".05em",
              }}
            >
              {bs.label.toUpperCase()}
            </span>
            {vehicle.hot && (
              <span
                style={{
                  background: C.danBg,
                  color: C.dan,
                  border: `1px solid ${C.danB}`,
                  fontSize: 8,
                  fontWeight: 700,
                  padding: "2px 6px",
                  borderRadius: 4,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <i className="ti ti-flame" style={{ fontSize: 8 }} />
                HOT
              </span>
            )}
            <StateBadge state={vehicle.state} />
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
            }}
            style={{
              background: "rgba(91,33,182,.08)",
              border: `1px solid ${C.border}`,
              width: 24,
              height: 24,
              borderRadius: "50%",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <i className="ti ti-heart" style={{ fontSize: 11, color: C.rp }} />
          </button>
        </div>
        <div
          style={{
            height: 150,
            marginBottom: 8,
            borderRadius: 12,
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",

            background: isTransparentVehicle
              ? "radial-gradient(circle at 50% 55%, rgba(124,58,237,.10), transparent 65%)"
              : "transparent",
          }}
        >
          <img
            src={getVehicleImage(vehicle)}
            alt={`${vehicle.year} ${vehicle.make} ${vehicle.model}`}
            style={{
              width: isTransparentVehicle ? "92%" : "100%",
              height: "100%",

              objectFit: isTransparentVehicle ? "contain" : "cover",

              display: "block",

              filter: isTransparentVehicle
                ? "drop-shadow(0 14px 24px rgba(17,24,39,.16))"
                : "none",

              transform: isTransparentVehicle ? "translateY(4px)" : "none",
            }}
          />
        </div>
        {/* Anika score bar under image */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 8px",
            borderRadius: 8,
            background: over ? C.danBg : "rgba(4,120,87,.07)",
            border: `1px solid ${over ? C.danB : C.sucB}`,
          }}
        >
          <i
            className="ti ti-sparkles"
            style={{ fontSize: 10, color: over ? C.dan : C.suc }}
          />
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: over ? C.dan : C.suc,
              flex: 1,
            }}
          >
            Anika: {vehicle.anikaScore}/100 ·{" "}
            {over ? "Above budget" : "Within budget"}
          </span>
          <span
            style={{
              fontSize: 9,
              color: over ? C.dan : C.suc,
              fontWeight: 600,
            }}
          >
            {over ? "↑" : "↓"}
            {Math.abs(weekly - CUSTOMER.weeklyBudget)}/wk
          </span>
        </div>
      </div>

      {/* Content */}
      <div
        style={{
          padding: "12px 14px",
          flex: 1,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            fontSize: 9,
            color: C.t4,
            marginBottom: 2,
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <i className="ti ti-building-store" style={{ fontSize: 9 }} />
          {vehicle.dealer} ·{" "}
          {vehicle.days === 0 ? "Today" : `${vehicle.days}d ago`}
          <span
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              gap: 2,
              color: C.t4,
            }}
          >
            <i className="ti ti-eye" style={{ fontSize: 9 }} />
            {vehicle.views}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            marginBottom: 2,
          }}
        >
          {brandLogo && (
            <img
              src={brandLogo}
              alt={vehicle.make}
              style={{
                width: 18,
                height: 18,
                objectFit: "contain",
                flexShrink: 0,
              }}
            />
          )}

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 13,
              fontWeight: 700,
              color: C.t1,
              lineHeight: 1.25,
            }}
          >
            {vehicle.year} {vehicle.make} {vehicle.model}
          </div>
        </div>
        <div style={{ fontSize: 10, color: C.t3, marginBottom: 8 }}>
          {vehicle.variant}
        </div>

        {/* Specs chips */}
        <div
          style={{
            display: "flex",
            gap: 6,
            marginBottom: 10,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              fontSize: 9,
              color: C.t3,
              background: "#F9F7FF",
              border: `1px solid ${C.border}`,
              borderRadius: 5,
              padding: "2px 7px",
            }}
          >
            <i className="ti ti-road" style={{ fontSize: 9, color: C.t4 }} />
            {vehicle.odometer === 0 ? "New" : fmtN(vehicle.odometer) + "km"}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              fontSize: 9,
              color: FUEL_COL[vehicle.fuel],
              background:
                vehicle.fuel === "Electric" ||
                vehicle.fuel === "PHEV" ||
                vehicle.fuel === "Hybrid"
                  ? C.sucBg
                  : "#F9F7FF",
              border: `1px solid ${vehicle.fuel === "Electric" || vehicle.fuel === "PHEV" || vehicle.fuel === "Hybrid" ? C.sucB : C.border}`,
              borderRadius: 5,
              padding: "2px 7px",
            }}
          >
            <i
              className={`ti ${FUEL_IC[vehicle.fuel] || "ti-flame"}`}
              style={{ fontSize: 9 }}
            />
            {vehicle.fuel}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              fontSize: 9,
              color: C.t3,
              background: "#F9F7FF",
              border: `1px solid ${C.border}`,
              borderRadius: 5,
              padding: "2px 7px",
            }}
          >
            <i
              className="ti ti-settings-2"
              style={{ fontSize: 9, color: C.t4 }}
            />
            {vehicle.trans.includes("Auto") ? "Auto" : "Manual"}
          </span>
        </div>

        {/* THE BIG WEEKLY NUMBER */}
        <div style={{ marginTop: "auto" }}>
          <div
            style={{
              background: over
                ? "linear-gradient(135deg,#FEF2F2,#FEE2E2)"
                : "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
              border: `2px solid ${over ? C.danB : C.lv2}`,
              borderRadius: 11,
              padding: "11px 13px",
              marginBottom: 9,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 8,
                    fontWeight: 700,
                    color: over ? C.dan : C.rp,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    marginBottom: 2,
                  }}
                >
                  Weekly repayment
                </div>
                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 24,
                    fontWeight: 700,
                    color: over ? C.dan : C.rp,
                    lineHeight: 1,
                    letterSpacing: "-1px",
                  }}
                >
                  {fmtW(weekly)}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 8, color: C.t4, marginBottom: 1 }}>
                  Drive away
                </div>
                <div style={{ fontSize: 11, fontWeight: 600, color: C.t3 }}>
                  {fmt(vehicle.price)}
                </div>
                <div style={{ fontSize: 8, color: C.t4, marginTop: 1 }}>
                  {vehicle.finance.rate}% p.a. est.
                </div>
              </div>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onFinance(vehicle);
            }}
            style={{
              width: "100%",
              padding: "8px",
              borderRadius: 8,
              background: "linear-gradient(135deg,#7C3AED,#2563EB)",
              border: "none",
              color: "#fff",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "inherit",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
            }}
          >
            <i className="ti ti-calculator" style={{ fontSize: 12 }} />
            Finance with Lumio
          </button>
        </div>
      </div>
    </div>
  );
}
