import { C } from "@/shared/constants/theme";
import { calcWeekly, fmtW } from "@/features/marketplace/utils";
import { CUSTOMER } from "@/features/marketplace/constants";
import { Vehicle } from "@/features/marketplace/types";
import { GlassCard } from "@/shared/ui/glass";

interface AnikaInsightCardProps {
  vehicle: Vehicle;
}

export default function AnikaInsightCard({ vehicle }: AnikaInsightCardProps) {
  const weekly = calcWeekly(
    vehicle.price,
    10000,
    vehicle.finance.rate,
    60,
    vehicle.finance.balloon,
  );
  const over = weekly > CUSTOMER.weeklyBudget;
  const diff = Math.abs(weekly - CUSTOMER.weeklyBudget);
  const score = vehicle.anikaScore;
  const scoreCol = score >= 85 ? C.suc : score >= 70 ? C.warn : C.dan;
  const scoreBg = score >= 85 ? C.sucBg : score >= 70 ? C.warnBg : C.danBg;
  const scoreB = score >= 85 ? C.sucB : score >= 70 ? C.warnB : C.danB;
  return (
   <GlassCard
  variant="panel"
  style={{
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    border: "1px solid rgba(139,92,246,.34)",
  }}
>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: "linear-gradient(135deg,#7C3AED,#A855F7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <i
            className="ti ti-sparkles"
            style={{ fontSize: 13, color: "#fff" }}
          />
        </div>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.rp }}>
            Anika AI Insight
          </div>
          <div style={{ fontSize: 9, color: C.t3 }}>
            Based on your profile · Equifax 785
          </div>
        </div>
        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: 5,
            padding: "3px 10px",
            borderRadius: 6,
            background: over ? C.danBg : C.sucBg,
            border: `1px solid ${over ? C.danB : C.sucB}`,
          }}
        >
          <i
            className={`ti ${over ? "ti-alert-triangle" : "ti-circle-check"}`}
            style={{ fontSize: 10, color: over ? C.dan : C.suc }}
          />
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: over ? C.dan : C.suc,
            }}
          >
            {over ? "Over budget" : "Within budget"}
          </span>
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 7,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            background: "rgba(255,255,255,.28)",
border: "1px solid rgba(255,255,255,.32)",
            borderRadius: 9,
            padding: "9px 10px",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 8,
              color: C.t4,
              textTransform: "uppercase",
              letterSpacing: ".06em",
              marginBottom: 3,
            }}
          >
            Weekly repayment
          </div>
          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 17,
              fontWeight: 700,
              color: over ? C.dan : C.suc,
              letterSpacing: "-.3px",
            }}
          >
            {fmtW(weekly)}
          </div>
          <div style={{ fontSize: 8, color: C.t4, marginTop: 2 }}>
            {vehicle.finance.rate}% p.a.
          </div>
        </div>
        <div
          style={{
            background: "rgba(255,255,255,.28)",
border: "1px solid rgba(255,255,255,.32)",
            borderRadius: 9,
            padding: "9px 10px",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 8,
              color: C.t4,
              textTransform: "uppercase",
              letterSpacing: ".06em",
              marginBottom: 3,
            }}
          >
            Your budget
          </div>
          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 17,
              fontWeight: 700,
              color: C.rp,
              letterSpacing: "-.3px",
            }}
          >
            {fmtW(CUSTOMER.weeklyBudget)}
          </div>
          <div style={{ fontSize: 8, color: C.t4, marginTop: 2 }}>
            Estimated borrowing power
          </div>
        </div>
        <div
          style={{
            background: over ? C.danBg : C.sucBg,
            border: `1px solid ${over ? C.danB : C.sucB}`,
            borderRadius: 9,
            padding: "9px 10px",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 8,
              color: C.t4,
              textTransform: "uppercase",
              letterSpacing: ".06em",
              marginBottom: 3,
            }}
          >
            {over ? "Over by" : "Under by"}
          </div>
          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 17,
              fontWeight: 700,
              color: over ? C.dan : C.suc,
              letterSpacing: "-.3px",
            }}
          >
            {fmtW(diff)}
          </div>
          <div style={{ fontSize: 8, color: C.t4, marginTop: 2 }}>
            {over ? "Per week" : "Per week saved"}
          </div>
        </div>
      </div>
      <div
        style={{
          background: "rgba(91,33,182,.05)",
          border: `1px solid ${C.border}`,
          borderRadius: 8,
          padding: "8px 10px",
          display: "flex",
          alignItems: "flex-start",
          gap: 7,
        }}
      >
        <div
          style={{
            width: 18,
            height: 18,
            borderRadius: 5,
            background: scoreBg,
            border: `1px solid ${scoreB}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: 1,
          }}
        >
          <span style={{ fontSize: 9, fontWeight: 700, color: scoreCol }}>
            {score}
          </span>
        </div>
        <p style={{ fontSize: 10, color: C.t2, lineHeight: 1.55, margin: 0 }}>
          {vehicle.anikaNotes}
        </p>
      </div>
    </GlassCard>
  );
}
