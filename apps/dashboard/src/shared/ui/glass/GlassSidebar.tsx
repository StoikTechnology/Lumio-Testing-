import { CSSProperties, ReactNode } from "react";

interface GlassSidebarProps {
  children: ReactNode;
  style?: CSSProperties;
}

export function GlassSidebar({ children, style }: GlassSidebarProps) {
  return (
    <aside
      style={{
        background: "rgba(255,255,255,.76)",
        backdropFilter: "blur(26px) saturate(170%)",
        WebkitBackdropFilter: "blur(26px) saturate(170%)",
        border: "none",
        borderRadius: 24,
        boxShadow: "inset 0 1px 0 rgba(255,255,255,.95)",
        overflow: "hidden",
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </aside>
  );
}