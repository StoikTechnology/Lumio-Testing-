import { CSSProperties, forwardRef, ReactNode } from "react";

interface GlassBottomNavProps {
  children: ReactNode;
  tone?: "light" | "dark";
  style?: CSSProperties;
}

export const GlassBottomNav = forwardRef<HTMLDivElement, GlassBottomNavProps>(
  function GlassBottomNav({ children, tone = "light", style }, ref) {
    return (
      <div
        ref={ref}
        className={`liquid-bottom-nav nav-${tone}`}
        style={style}
      >
        {children}
      </div>
    );
  },
);