import { CSSProperties, ReactNode } from "react";

type GlassTopBarVariant = "mobile" | "desktop";

interface GlassTopBarProps {
  children: ReactNode;
  variant?: GlassTopBarVariant;
  style?: CSSProperties;
}

const variantStyle: Record<GlassTopBarVariant, CSSProperties> = {
  mobile: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 80,
    height: 56,
    padding: "0 16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "rgba(255,255,255,.16)",
    backdropFilter: "blur(28px) saturate(190%)",
    WebkitBackdropFilter: "blur(28px) saturate(190%)",
    borderBottom: "1px solid rgba(255,255,255,.22)",
    boxShadow:
      "0 12px 30px rgba(31,41,55,.055), inset 0 1px 0 rgba(255,255,255,.52)",
    overflow: "hidden",
  },

  desktop: {
    position: "absolute",
    top: 12,
    left: 14,
    right: 34,
    zIndex: 30,
    padding: "16px 20px",
    boxSizing: "border-box",
    backdropFilter: "blur(38px) saturate(220%)",
    WebkitBackdropFilter: "blur(38px) saturate(220%)",
    background: "rgba(255,255,255,.06)",
    border: "none",
    boxShadow: "none",
    borderRadius: 999,
  },
};

export function GlassTopBar({
  children,
  variant = "mobile",
  style,
}: GlassTopBarProps) {
  return (
    <div
      style={{
        boxSizing: "border-box",
        ...variantStyle[variant],
        ...style,
      }}
    >
      {children}
    </div>
  );
}