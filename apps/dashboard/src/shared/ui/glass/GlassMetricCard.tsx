import { CSSProperties, ReactNode } from "react";
import { GlassCard } from "./GlassCard";

interface GlassMetricCardProps {
  label: string;
  value: ReactNode;
  sub?: string;
  icon?: string;
  tone?: "default" | "success" | "danger" | "primary" | "warning";
  style?: CSSProperties;
}

const toneColor = {
  default: "rgba(24,14,52,.98)",
  success: "#047857",
  danger: "#B91C1C",
  primary: "#7C3AED",
  warning: "#B45309",
};

export function GlassMetricCard({
  label,
  value,
  sub,
  icon,
  tone = "default",
  style,
}: GlassMetricCardProps) {
  return (
    <GlassCard
      variant="tile"
      style={{
        minHeight: 72,
        ...style,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {icon && (
          <i
            className={`ti ${icon}`}
            style={{ fontSize: 14, color: toneColor[tone] }}
          />
        )}
        <div
          style={{
            minHeight: 22,
            fontSize: 9,
            fontWeight: 800,
            color: "rgba(62,45,105,.70)",
            textTransform: "uppercase",
            letterSpacing: ".06em",
            lineHeight: 1.15,
            whiteSpace: "pre-line",
          }}
        >
          {label}
        </div>
      </div>

      <div
        style={{
          fontFamily: "'Sora',sans-serif",
          fontSize: 18,
          fontWeight: 800,
          color: toneColor[tone],
          marginTop: 8,
          letterSpacing: "-.03em",
        }}
      >
        {value}
      </div>

      {sub && (
        <div
          style={{
            minHeight: 28,
            fontSize: 10,
            color: "rgba(62,45,105,.76)",
            marginTop: 3,
            lineHeight: 1.35,
          }}
        >
          {sub}
        </div>
      )}
    </GlassCard>
  );
}
