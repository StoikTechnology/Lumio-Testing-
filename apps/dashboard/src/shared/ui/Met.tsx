import { CSSProperties } from "react";
import { GlassMetricCard } from "@/shared/ui/glass";

type MetVariant = "g" | "r" | "ac" | "w";

interface MetProps {
  label: string;
  value: React.ReactNode;
  sub?: string;
  v?: MetVariant;
  style?: CSSProperties;
}

const toneMap: Record<
  MetVariant,
  "success" | "danger" | "primary" | "warning"
> = {
  g: "success",
  r: "danger",
  ac: "primary",
  w: "warning",
};

export function Met({ label, value, sub, v, style }: MetProps) {
  return (
    <GlassMetricCard
      label={label}
      value={value}
      sub={sub}
      tone={v ? toneMap[v] : "default"}
      style={style}
    />
  );
}
