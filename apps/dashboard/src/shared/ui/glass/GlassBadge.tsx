import { CSSProperties, ReactNode } from "react";

interface GlassBadgeProps {
  children: ReactNode;
  tone?: "neutral" | "danger" | "primary";
  style?: CSSProperties;
}

export function GlassBadge({
  children,
  tone = "neutral",
  style,
}: GlassBadgeProps) {
  const color =
    tone === "danger"
      ? "#D13A3A"
      : tone === "primary"
        ? "rgba(91,33,182,.96)"
        : "rgba(62,45,105,.86)";

  const border =
    tone === "danger"
      ? "1px solid rgba(255,120,120,.28)"
      : tone === "primary"
        ? "1px solid rgba(139,92,246,.26)"
        : "1px solid rgba(255,255,255,.34)";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        padding: "2px 7px",
        borderRadius: 999,
        background: "rgba(255,255,255,.22)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        border,
        color,
        fontSize: 9,
        fontWeight: 800,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </span>
  );
}
