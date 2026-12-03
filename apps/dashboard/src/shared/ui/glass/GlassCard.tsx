import { CSSProperties, ElementType, MouseEventHandler, ReactNode } from "react";

type GlassVariant = "tile" | "panel" | "hero" | "modal";

interface GlassCardProps {
  children: ReactNode;
  as?: ElementType;
  variant?: GlassVariant;
  className?: string;
  style?: CSSProperties;
  contentStyle?: CSSProperties;
  onClick?: MouseEventHandler<HTMLDivElement>;
}

const variantStyle: Record<GlassVariant, CSSProperties> = {
  tile: {
    borderRadius: 18,
    padding: 14,
    background:
      "linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.08))",
    backdropFilter: "blur(26px) saturate(180%)",
    WebkitBackdropFilter: "blur(26px) saturate(180%)",
    border: "1px solid rgba(255,255,255,.34)",
    boxShadow: `
      inset 0 1px 0 rgba(255,255,255,.55),
      inset 0 -1px 0 rgba(255,255,255,.08),
      0 10px 26px rgba(18,18,35,.05)
    `,
  },
  panel: {
    borderRadius: 22,
    padding: 18,
    background:
      "linear-gradient(180deg, rgba(255,255,255,.22), rgba(255,255,255,.10))",
    backdropFilter: "blur(32px) saturate(185%)",
    WebkitBackdropFilter: "blur(32px) saturate(185%)",
    border: "1px solid rgba(255,255,255,.40)",
    boxShadow: `
      inset 0 1px 0 rgba(255,255,255,.60),
      inset 0 -1px 0 rgba(255,255,255,.10),
      0 16px 34px rgba(18,18,35,.07)
    `,
  },
  hero: {
    borderRadius: 24,
    padding: 22,
    background:
      "linear-gradient(180deg, rgba(255,255,255,.28), rgba(255,255,255,.12))",
    backdropFilter: "blur(38px) saturate(190%)",
    WebkitBackdropFilter: "blur(38px) saturate(190%)",
    border: "1px solid rgba(255,255,255,.46)",
    boxShadow: `
      inset 0 1px 0 rgba(255,255,255,.68),
      inset 0 -1px 0 rgba(255,255,255,.10),
      0 20px 46px rgba(18,18,35,.08)
    `,
  },
  modal: {
    borderRadius: 28,
    padding: 24,

    background:
      "linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,.16))",

    backdropFilter: "blur(34px) saturate(180%)",
    WebkitBackdropFilter: "blur(34px) saturate(180%)",

    border: "1px solid rgba(255,255,255,.42)",

    boxShadow: `
    inset 0 1px 0 rgba(255,255,255,.62),
    inset 0 -1px 0 rgba(255,255,255,.08),
    0 18px 54px rgba(60,38,120,.12)
  `,
  },
};

export function GlassCard({
  children,
  as: Component = "div",
  variant = "tile",
  className,
  style,
  contentStyle,
  onClick,
}: GlassCardProps) {
  return (
    <Component
      className={className}
      onClick={onClick}
      style={{
        position: "relative",
        overflow: "hidden",
        boxSizing: "border-box",
        fontFamily: "inherit",
        appearance: "none",
        webkitAppearance: "none",
        cursor: onClick ? "pointer" : undefined,
        outline: "none",
        ...variantStyle[variant],
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          borderRadius: "inherit",
          background:
            "linear-gradient(145deg, rgba(255,255,255,.20), rgba(255,255,255,.08) 22%, rgba(255,255,255,.03) 45%, transparent 72%)",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: "-35%",
          left: "-18%",
          width: "72%",
          height: "72%",
          pointerEvents: "none",
          background:
            "radial-gradient(circle, rgba(255,255,255,.18) 0%, rgba(255,255,255,0) 72%)",
          filter: "blur(18px)",
          transform: "rotate(-18deg)",
        }}
      />

      <div style={{ position: "relative", zIndex: 1, ...contentStyle }}>
        {children}
      </div>
    </Component>
  );
}
