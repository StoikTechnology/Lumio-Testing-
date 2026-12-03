import { ReactNode } from "react";
import { GlassCard } from "./glass/GlassCard";

interface AlertBoxProps {
  v?: "warn" | "suc";
  icon?: string;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}

const alertStyle = {
  warn: {
    color: "#B45309",
    border: "1px solid rgba(245,158,11,.24)",
    background:
      "linear-gradient(180deg, rgba(255,244,214,.24), rgba(255,255,255,.08))",
  },
  suc: {
    color: "#047857",
    border: "1px solid rgba(34,197,94,.24)",
    background:
      "linear-gradient(180deg, rgba(220,252,231,.22), rgba(255,255,255,.08))",
  },
};

export function AlertBox({
  v = "warn",
  icon,
  title,
  children,
  action,
}: AlertBoxProps) {
  const s = alertStyle[v];

  return (
    <GlassCard
      variant="tile"
      style={{
        borderRadius: 11,
        padding: "10px 13px",
        marginBottom: 9,
        border: s.border,
        background: s.background,
      }}
      contentStyle={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
      }}
    >
      {icon && (
        <i
          className={`ti ${icon}`}
          style={{
            fontSize: 15,
            color: s.color,
            marginTop: 1,
            flexShrink: 0,
          }}
        />
      )}

      <div style={{ flex: 1, minWidth: 0 }}>
        {title && (
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: "rgba(24,14,52,.92)",
            }}
          >
            {title}
          </div>
        )}

        <div
          style={{
            fontSize: 10,
            color: "rgba(62,45,105,.76)",
            marginTop: 2,
            lineHeight: 1.45,
          }}
        >
          {children}
        </div>
      </div>

      {action}
    </GlassCard>
  );
}
