import { C } from "@/shared/constants/theme";
import { useMemo } from "react";
import { fmt } from "@/shared/lib/format";
import { useViewport } from "@/shared/hooks/useViewport";
import { calcWeekly, fmtN, fmtW } from "@/features/marketplace/utils";
import { CUSTOMER, FUEL_COL, FUEL_IC, MK_BADGE } from "@/features/marketplace/constants";
import { Vehicle } from "@/features/marketplace/types";
import StateBadge from "@/features/marketplace/components/StateBadge";
import AnikaRing from "@/features/marketplace/components/AnikaRing";
import AnikaInsightCard from "@/features/marketplace/components/AnikaInsightCard";
import Stars from "@/features/marketplace/components/Stars";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassBadge, GlassButton, GlassCard } from "@/shared/ui/glass";
import { getVehicleLogo } from "@/features/marketplace/data/vehicleLogos";
import { getVehicleImage } from "@/features/marketplace/data/imageMap";
import { ListingPanel } from "@/features/marketplace/autopass/ui/ListingPanel";
import type { AutopassState } from "@/features/marketplace/autopass/useAutopass";

interface DetailModalProps {
  vehicle: Vehicle;
  onClose: () => void;
  onFinance: (vehicle: Vehicle) => void;
  onTestDrive: (vehicle: Vehicle) => void;
  onDeposit: (vehicle: Vehicle) => void;
  onApply: (vehicle: Vehicle) => void;
  onEnquire: (vehicle: Vehicle) => void;
  store: AutopassState;
  onOpenDeal: (dealId: string) => void;
}

export default function DetailModal({
  vehicle,
  onClose,
  onFinance,
  onTestDrive,
  onDeposit,
  onApply,
  onEnquire,
  store,
  onOpenDeal,
}: DetailModalProps) {
  const { isMobile } = useViewport();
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
  const brandLogo = getVehicleLogo(vehicle.make);

  const isTransparentVehicle =
    vehicle.img.startsWith("tesla_") || vehicle.img === "myloan";
  const bs = MK_BADGE[vehicle.badge];
  const over = weekly > CUSTOMER.weeklyBudget;

  return (
    <ModalShell
      onClose={onClose}
      zIndex={200}
      style={{
        maxWidth: 660,
        width: "100%",
        padding: 0,
        overflow: "hidden",
      }}
    >
      {/* Hero */}
      <div
        style={{
          position: "relative",
          padding: "24px 24px 18px",
          borderBottom: "1px solid rgba(255,255,255,.22)",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "280px minmax(0, 1fr)",
            gap: isMobile ? 12 : 18,
            alignItems: "start",
            paddingRight: isMobile ? 0 : 36,
          }}
        >
          <div
            style={{
              width: "100%",
              height: isMobile ? 190 : 170,
              borderRadius: 12,
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",

              background: isTransparentVehicle
                ? "radial-gradient(circle at 50% 55%, rgba(124,58,237,.10), transparent 65%)"
                : "transparent",

              marginTop: isMobile ? 18 : 0,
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
              }}
            />
          </div>

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                gap: 5,
                marginBottom: 7,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <GlassBadge tone="primary">{bs.label.toUpperCase()}</GlassBadge>

              {vehicle.hot && <GlassBadge tone="danger">HOT</GlassBadge>}

              <StateBadge state={vehicle.state} />

              <GlassBadge>
                <i className="ti ti-shield-check" />
                PPSR Clear
              </GlassBadge>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginBottom: 4,
              }}
            >
              {brandLogo && (
                <img
                  src={brandLogo}
                  alt={vehicle.make}
                  style={{
                    width: 26,
                    height: 26,
                    objectFit: "contain",
                    flexShrink: 0,
                  }}
                />
              )}

              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 24,
                  fontWeight: 800,
                  color: C.t1,
                  lineHeight: 1.15,
                }}
              >
                {vehicle.year} {vehicle.make} {vehicle.model}
              </div>
            </div>

            <div style={{ fontSize: 14, color: C.t3, marginBottom: 14 }}>
              {vehicle.variant}
            </div>

            <div
              style={{
                display: "flex",
                gap: 14,
                alignItems: "stretch",
              }}
            >
              <GlassCard
                variant="panel"
                style={{
                  flex: 1,
                  padding: "12px 16px",
                  borderRadius: 14,
                  border: over
                    ? "1px solid rgba(248,113,113,.30)"
                    : "1px solid rgba(139,92,246,.24)",
                  background: over
                    ? "linear-gradient(180deg, rgba(255,245,245,.22), rgba(255,255,255,.08))"
                    : "linear-gradient(180deg, rgba(255,255,255,.24), rgba(255,255,255,.10))",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: over ? C.dan : C.rp,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    marginBottom: 2,
                  }}
                >
                  Est. weekly repayment
                </div>

                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 36,
                    fontWeight: 800,
                    color: over ? C.dan : C.rp,
                    lineHeight: 1,
                    letterSpacing: "-1px",
                  }}
                >
                  {fmtW(weekly)}
                </div>

                <div
                  style={{
                    fontSize: 10,
                    color: C.t4,
                    marginTop: 5,
                    lineHeight: 1.4,
                  }}
                >
                  {vehicle.finance.rate}% p.a. · 60 months · $10k deposit ·{" "}
                  {fmt(vehicle.price)} drive away
                </div>
              </GlassCard>

              <div style={{ alignSelf: "center" }}>
                <AnikaRing score={vehicle.anikaScore} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5,1fr)",
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        {[
          {
            i: "ti-road",
            l: "Odometer",
            v: vehicle.odometer === 0 ? "0 km" : fmtN(vehicle.odometer) + "km",
          },
          {
            i: FUEL_IC[vehicle.fuel] || "ti-flame",
            l: "Fuel",
            v: vehicle.fuel,
            c: FUEL_COL[vehicle.fuel],
          },
          { i: "ti-settings-2", l: "Trans.", v: vehicle.trans.split(" ")[0] },
          {
            i: "ti-map-pin",
            l: "Location",
            v: `${vehicle.suburb}, ${vehicle.state}`,
          },
          {
            i: "ti-star-filled",
            l: "ANCAP",
            v: `${vehicle.safetyRating}-Star`,
          },
        ].map((s, i) => (
          <div
            key={s.l}
            style={{
              padding: "11px 8px",
              borderRight: i < 4 ? `1px solid ${C.border}` : "none",
              textAlign: "center",
            }}
          >
            <i
              className={`ti ${s.i}`}
              style={{
                fontSize: 15,
                color: s.c || C.rp,
                marginBottom: 4,
                display: "block",
              }}
            />
            <div
              style={{
                fontSize: 8,
                color: C.t4,
                textTransform: "uppercase",
                letterSpacing: ".05em",
                marginBottom: 2,
              }}
            >
              {s.l}
            </div>
            <div style={{ fontSize: 10, fontWeight: 600, color: s.c || C.t1 }}>
              {s.v}
            </div>
          </div>
        ))}
      </div>

      <div style={{ padding: "18px 22px" }}>
        {/* Anika AI block */}
        <AnikaInsightCard vehicle={vehicle} />

        {/* Specs */}
        <div style={{ marginTop: 18, marginBottom: 16 }}>
          <div
            style={{
              fontSize: 8,
              fontWeight: 800,
              color: C.t4,
              letterSpacing: ".08em",
              textTransform: "uppercase",
              marginBottom: 9,
            }}
          >
            Specifications
          </div>

          <GlassCard
            variant="tile"
            style={{
              padding: 0,
              borderRadius: 14,
              overflow: "hidden",
            }}
          >
            {[
              ["Engine", vehicle.engine],
              ["Power", vehicle.power],
              ["Torque", vehicle.torque],
              ["Body", vehicle.body],
              ["Colour", vehicle.color],
              ["Seats", `${vehicle.seats} seats`],
              ["Origin", vehicle.origin],
              ["Location", `${vehicle.suburb}, ${vehicle.state}`],
            ].map(([l, v], i, arr) => (
              <div
                key={l}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 14,
                  padding: "12px 14px",
                  borderBottom:
                    i === arr.length - 1
                      ? "none"
                      : "1px solid rgba(255,255,255,.18)",
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: "rgba(113,86,160,.72)",
                    minWidth: 80,
                  }}
                >
                  {l}
                </span>

                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: "rgba(31,16,58,.96)",
                    textAlign: "right",
                    overflowWrap: "anywhere",
                  }}
                >
                  {v}
                </span>
              </div>
            ))}
          </GlassCard>
        </div>

        {/* PPSR + Safety + Service row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 8,
            marginBottom: 16,
          }}
        >
          <GlassCard
            style={{
              background: C.sucBg,
              border: `1px solid ${C.sucB}`,
              borderRadius: 10,
              padding: "10px 12px",
              textAlign: "center",
            }}
          >
            <i
              className="ti ti-shield-check"
              style={{
                fontSize: 18,
                color: C.suc,
                marginBottom: 5,
                display: "block",
              }}
            />
            <div
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: C.suc,
                marginBottom: 2,
              }}
            >
              PPSR Clear
            </div>
            <div style={{ fontSize: 8, color: C.t4, lineHeight: 1.4 }}>
              No encumbrances, write-offs or stolen records
            </div>
          </GlassCard>
          <div
            style={{
              background: C.infBg,
              border: `1px solid ${C.infB}`,
              borderRadius: 10,
              padding: "10px 12px",
              textAlign: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginBottom: 5,
              }}
            >
              <Stars n={vehicle.safetyRating} />
            </div>
            <div
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: C.inf,
                marginBottom: 2,
              }}
            >
              {vehicle.safetyRating}-Star ANCAP
            </div>
            <div style={{ fontSize: 8, color: C.t4, lineHeight: 1.4 }}>
              Maximum safety rating
            </div>
          </div>
          <div
            style={{
              background: C.lvL,
              border: `1px solid ${C.lv2}`,
              borderRadius: 10,
              padding: "10px 12px",
              textAlign: "center",
            }}
          >
            <i
              className="ti ti-history"
              style={{
                fontSize: 18,
                color: C.rp,
                marginBottom: 5,
                display: "block",
              }}
            />
            <div
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: C.rp,
                marginBottom: 2,
              }}
            >
              Digital Log
            </div>
            <a
              href={vehicle.serviceUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: 8,
                color: C.inf,
                textDecoration: "underline",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
              }}
            >
              View history
              <i className="ti ti-external-link" style={{ fontSize: 8 }} />
            </a>
          </div>
        </div>

        {/* Features */}
        <div style={{ marginBottom: 16 }}>
          <div
            style={{
              fontSize: 8,
              fontWeight: 700,
              color: C.t4,
              letterSpacing: ".08em",
              textTransform: "uppercase",
              marginBottom: 8,
            }}
          >
            Key features
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {vehicle.features.map((f) => (
              <GlassBadge
                key={f}
                tone="primary"
                style={{
                  padding: "3px 9px",
                  fontSize: 10,
                  fontWeight: 700,
                  gap: 3,
                }}
              >
                <i
                  className="ti ti-check"
                  style={{ fontSize: 9, color: C.suc }}
                />
                {f}
              </GlassBadge>
            ))}
          </div>
        </div>

        <GlassCard
          variant="panel"
          style={{
            borderRadius: 11,
            padding: "12px 14px",
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontSize: 8,
              fontWeight: 800,
              color: C.t4,
              textTransform: "uppercase",
              letterSpacing: ".07em",
              marginBottom: 8,
            }}
          >
            Dealer
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: C.t1,
                  marginBottom: 2,
                }}
              >
                {vehicle.dealer}
              </div>

              <div style={{ fontSize: 10, color: C.t3 }}>
                {vehicle.suburb}, {vehicle.state} · {vehicle.views} views ·{" "}
                {vehicle.days === 0 ? "Listed today" : `${vehicle.days}d ago`}
              </div>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <a
                href={`tel:${vehicle.dealerPhone}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 11px",
                  borderRadius: 7,
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.08))",
                  border: "1px solid rgba(255,255,255,.34)",
                  color: C.rp,
                  fontSize: 11,
                  textDecoration: "none",
                  fontWeight: 600,
                }}
              >
                <i className="ti ti-phone" style={{ fontSize: 11 }} />
                Call
              </a>

              <button
                type="button"
                onClick={() => onEnquire(vehicle)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 11px",
                  borderRadius: 7,
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.08))",
                  border: "1px solid rgba(255,255,255,.34)",
                  color: C.rp,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                <i className="ti ti-message" style={{ fontSize: 11 }} />
                Message
              </button>
            </div>
          </div>
        </GlassCard>

        <ListingPanel vehicle={vehicle} store={store} onOpenDeal={onOpenDeal} />
        {/* Action row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 9,
            marginBottom: 9,
          }}
        >
          <GlassButton
            variant="secondary"
            onClick={() => onTestDrive(vehicle)}
            style={{
              padding: 10,
              borderRadius: 9,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <i className="ti ti-steering-wheel" style={{ fontSize: 14 }} />
            Book test drive
          </GlassButton>

          <GlassButton
            variant="danger"
            onClick={() => onDeposit(vehicle)}
            style={{
              padding: 10,
              borderRadius: 9,
              fontSize: 12,
              fontWeight: 700,
              color: C.warn,
              border: "1px solid rgba(245,158,11,.26)",
              background:
                "linear-gradient(180deg, rgba(255,247,237,.24), rgba(255,255,255,.08))",
            }}
          >
            <i className="ti ti-shopping-cart" style={{ fontSize: 14 }} />
            Buy and pay deposit
          </GlassButton>
        </div>

        <GlassButton
          variant="secondary"
          onClick={() => onFinance(vehicle)}
          style={{
            width: "100%",
            marginBottom: 9,
            padding: 10,
            borderRadius: 9,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <i className="ti ti-calculator" style={{ fontSize: 14 }} />
          Open finance calculator
        </GlassButton>
        <GlassButton
          variant="secondary"
          onClick={() => onEnquire(vehicle)}
          style={{
            width: "100%",
            marginBottom: 9,
            padding: 10,
            borderRadius: 9,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <i className="ti ti-message-dollar" style={{ fontSize: 14 }} />
          Enquire, make an offer or add a trade-in
        </GlassButton>

        <GlassButton
          variant="primary"
          onClick={() => onApply(vehicle)}
          style={{
            width: "100%",
            padding: 12,
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 800,
          }}
        >
          <i className="ti ti-send" style={{ fontSize: 15 }} />
          Send to my broker to finalise finance
        </GlassButton>
      </div>
    </ModalShell>
  );
}
