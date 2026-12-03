import { CSSProperties, MouseEventHandler, ReactNode } from "react";

interface GlassIconProps {
  children: ReactNode;
  size?: number;
  radius?: number;
  style?: CSSProperties;
  onClick?: MouseEventHandler<HTMLDivElement>;
}

export function GlassIcon({
  children,
  size = 42,
  radius = 13,
  style,
  onClick,
}: GlassIconProps) {
  return (
    <div
      onClick={onClick}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background:
          "linear-gradient(180deg, rgba(255,255,255,.20), rgba(255,255,255,.08))",
        backdropFilter: "blur(18px) saturate(170%)",
        WebkitBackdropFilter: "blur(18px) saturate(170%)",
        border: "1px solid rgba(255,255,255,.30)",
        boxShadow: `
          inset 0 1px 0 rgba(255,255,255,.45),
          0 8px 18px rgba(18,18,35,.04)
        `,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        boxSizing: "border-box",
        cursor: onClick ? "pointer" : undefined,
        userSelect: "none",
        ...style,
      }}
    >
      {children}
    </div>
  );
}
