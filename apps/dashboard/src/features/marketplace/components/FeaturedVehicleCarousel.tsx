import { CSSProperties, useState } from "react";
import { C } from "@/shared/constants/theme";
import { fmt } from "@/shared/lib/format";
import { useViewport } from "@/shared/hooks/useViewport";
import { Vehicle } from "@/features/marketplace/types";
import { calcWeekly, fmtW } from "@/features/marketplace/utils";
import { vehicleImages } from "@/features/marketplace/data/imageMap";

interface FeaturedVehicleCarouselProps {
  vehicles: Vehicle[];
  onSelect: (vehicle: Vehicle) => void;
  onBrowseAll: () => void;
}

export default function FeaturedVehicleCarousel({
  vehicles,
  onSelect,
  onBrowseAll,
}: FeaturedVehicleCarouselProps) {
  const { isMobile } = useViewport();
  const [activeIndex, setActiveIndex] = useState(0);

  if (!vehicles.length) return null;

  const total = vehicles.length;
  const vehicle = vehicles[activeIndex];

  const weekly = calcWeekly(
    vehicle.price,
    10000,
    vehicle.finance.rate,
    60,
    vehicle.finance.balloon,
  );

  const imgKey = vehicle.img as keyof typeof vehicleImages;
  const img = vehicle.photoUrl ?? vehicleImages[imgKey] ?? vehicle.img;

  const goPrev = () => {
    setActiveIndex((activeIndex - 1 + total) % total);
  };

  const goNext = () => {
    setActiveIndex((activeIndex + 1) % total);
  };

  return (
    <section
      style={{
        position: "relative",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 50% 18%, rgba(124,58,237,.13), transparent 48%), linear-gradient(180deg, rgba(255,255,255,.98), rgba(250,248,255,.96))",
        border: `1px solid ${C.border}`,
        borderRadius: 22,
        padding: isMobile ? "20px 16px 24px" : "28px 32px 30px",
        marginBottom: 16,
        boxShadow: "0 18px 48px rgba(91,33,182,.06)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 16,
          marginBottom: isMobile ? 20 : 26,
        }}
      >
        <div>
          <h3
            style={{
              margin: 0,
              fontFamily: "'Sora',sans-serif",
              fontSize: isMobile ? 20 : 24,
              fontWeight: 900,
              color: C.t1,
              letterSpacing: "-.04em",
            }}
          >
            Featured
          </h3>
          <p
            style={{
              margin: "7px 0 0",
              fontSize: isMobile ? 11 : 12,
              color: C.t3,
            }}
          >
            Discover vehicles selected for you.
          </p>
        </div>

        <button
          onClick={onBrowseAll}
          style={{
            height: isMobile ? 40 : 44,
            padding: isMobile ? "0 13px" : "0 18px",
            borderRadius: 13,
            border: `1.5px solid ${C.lv2}`,
            background: C.lvL,
            color: C.rp,
            fontSize: isMobile ? 11 : 12,
            fontWeight: 800,
            cursor: "pointer",
            fontFamily: "inherit",
            whiteSpace: "nowrap",
            alignItems: "center",
            justifyContent: "center",
            lineHeight: 1,
          }}
        >
          Browse all
        </button>
      </div>

      <div
        style={{
          position: "relative",
          minHeight: isMobile ? 380 : 470,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {total > 1 && (
          <button onClick={goPrev} style={arrowStyle("left", isMobile)}>
            <i className="ti ti-chevron-left" />
          </button>
        )}

        <div
          key={vehicle.id}
          style={{
            width: "100%",
            maxWidth: 780,
            textAlign: "center",
            animation: "featuredFade .28s ease-out",
          }}
        >
          <button
            onClick={() => onSelect(vehicle)}
            style={{
              border: "none",
              background: "transparent",
              padding: 0,
              margin: 0,
              width: "100%",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            <div
              style={{
                height: isMobile ? 210 : 285,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: isMobile ? 18 : 24,
              }}
            >
              <img
                src={img}
                alt={`${vehicle.year} ${vehicle.make} ${vehicle.model}`}
                style={{
                  maxWidth: isMobile ? "96%" : "92%",
                  maxHeight: "100%",
                  objectFit: "contain",
                  display: "block",
                  filter: "drop-shadow(0 32px 34px rgba(31,41,55,.17))",
                  mixBlendMode: "multiply",
                }}
              />
            </div>

            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: isMobile ? 25 : 34,
                fontWeight: 950,
                color: C.t1,
                lineHeight: 1.04,
                letterSpacing: "-.055em",
                whiteSpace: isMobile ? "normal" : "nowrap",
              }}
            >
              {vehicle.year} {vehicle.make} {vehicle.model}
            </div>

            <div
              style={{
                marginTop: 8,
                fontSize: isMobile ? 13 : 15,
                color: C.t3,
              }}
            >
              {vehicle.variant} · {vehicle.fuel}
            </div>

            <div
              style={{
                width: "100%",
                maxWidth: 520,
                margin: isMobile ? "22px auto 0" : "26px auto 0",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: isMobile ? 16 : 30,
              }}
            >
              <Metric label="Est. weekly" value={fmtW(weekly)} highlight />
              <Metric label="Drive away" value={fmt(vehicle.price)} />
            </div>

            <div
              style={{
                marginTop: isMobile ? 22 : 26,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                color: C.rp,
                fontSize: 13,
                fontWeight: 850,
              }}
            >
              View vehicle
              <i className="ti ti-arrow-right" style={{ fontSize: 14 }} />
            </div>
          </button>
        </div>

        {total > 1 && (
          <button onClick={goNext} style={arrowStyle("right", isMobile)}>
            <i className="ti ti-chevron-right" />
          </button>
        )}
      </div>

      {total > 1 && (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 8,
            marginTop: 4,
          }}
        >
          {vehicles.map((v, i) => (
            <button
              key={v.id}
              onClick={() => setActiveIndex(i)}
              style={{
                width: i === activeIndex ? 28 : 8,
                height: 8,
                borderRadius: 999,
                border: "none",
                background: i === activeIndex ? C.rp : C.border2,
                cursor: "pointer",
                transition: "all .22s ease",
              }}
            />
          ))}
        </div>
      )}

      <style>
        {`
          @keyframes featuredFade {
            from {
              opacity: .35;
              transform: translateY(8px) scale(.985);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }
        `}
      </style>
    </section>
  );
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 900,
          color: C.t4,
          textTransform: "uppercase",
          letterSpacing: ".07em",
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 34,
          fontWeight: 950,
          color: highlight ? C.rp : C.t1,
          lineHeight: 1,
          letterSpacing: "-.055em",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function arrowStyle(side: "left" | "right", isMobile: boolean): CSSProperties {
  return {
    position: "absolute",
    [side]: isMobile ? 6 : 34,
    top: "42%",
    transform: "translateY(-50%)",
    width: isMobile ? 42 : 52,
    height: isMobile ? 42 : 52,
    borderRadius: "50%",
    border: `1.5px solid rgba(196,181,253,.8)`,
    background: "rgba(255,255,255,.74)",
    color: C.t1,
    fontSize: isMobile ? 20 : 24,
    cursor: "pointer",
    boxShadow: "0 16px 34px rgba(31,41,55,.12)",
    zIndex: 5,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
  };
}