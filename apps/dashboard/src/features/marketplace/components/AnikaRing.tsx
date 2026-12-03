import { C } from "@/shared/constants/theme";

interface AnikaRingProps {
  score: number;
}

export default function AnikaRing({ score }: AnikaRingProps) {
  const r = 22,
    circ = 2 * Math.PI * r;
  const pct = score / 100;
  const col = score >= 85 ? C.suc : score >= 70 ? C.warn : C.dan;
  const bg = score >= 85 ? C.sucBg : score >= 70 ? C.warnBg : C.danBg;
  return (
    <div style={{ position: "relative", width: 54, height: 54, flexShrink: 0 }}>
      <svg width="54" height="54" viewBox="0 0 54 54">
        <circle
          cx="27"
          cy="27"
          r={r}
          fill={bg}
          stroke={C.border}
          strokeWidth="1.5"
        />
        <circle
          cx="27"
          cy="27"
          r={r}
          fill="none"
          stroke={C.border}
          strokeWidth="3"
        />
        <circle
          cx="27"
          cy="27"
          r={r}
          fill="none"
          stroke={col}
          strokeWidth="3"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round"
          transform="rotate(-90 27 27)"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 12,
            fontWeight: 700,
            color: col,
            lineHeight: 1,
          }}
        >
          {score}
        </div>
        <div style={{ fontSize: 7, color: C.t4, marginTop: 1 }}>Anika</div>
      </div>
    </div>
  );
}
