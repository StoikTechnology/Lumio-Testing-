import { CSSProperties } from "react";
import { GlassBadge } from "@/shared/ui/glass";

interface PillProps {
  label: string;
  v?: string;
  icon?: string;
  style?: CSSProperties;
}

const toneMap: Record<string, "neutral" | "danger" | "primary"> = {
  pg: "neutral",
  pa: "neutral",
  pr: "danger",
  pp: "primary",
  pb: "neutral",
};

const colorMap: Record<string, CSSProperties> = {
  pg: {
    color: "rgba(22,101,52,.96)",
    border: "1px solid rgba(34,197,94,.24)",
  },
  pa: {
    color: "rgba(180,83,9,.96)",
    border: "1px solid rgba(245,158,11,.24)",
  },
  pr: {
    color: "rgba(170,28,28,.96)",
    border: "1px solid rgba(255,120,120,.28)",
  },
  pp: {
    color: "rgba(91,33,182,.96)",
    border: "1px solid rgba(139,92,246,.26)",
  },
  pb: {
    color: "rgba(3,105,161,.96)",
    border: "1px solid rgba(14,165,233,.24)",
  },
};

export const Pill = ({ label, v = "pp", icon, style }: PillProps) => {
  return (
    <GlassBadge
      tone={toneMap[v] ?? "neutral"}
      style={{
        padding: "3px 10px",
        fontSize: 10,
        fontWeight: 700,
        gap: 4,
        ...colorMap[v],
        ...style,
      }}
    >
      {icon && <i className={`ti ${icon}`} style={{ fontSize: 10 }} />}
      {label}
    </GlassBadge>
  );
};
