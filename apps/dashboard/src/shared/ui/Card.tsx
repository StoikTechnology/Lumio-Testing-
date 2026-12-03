import { CSSProperties, MouseEventHandler, ReactNode } from "react";
import { GlassCard } from "@/shared/ui/glass/GlassCard";

interface CardProps {
  children: ReactNode;
  gradient?: boolean;
  style?: CSSProperties;
  onClick?: MouseEventHandler<HTMLElement>;
}

export const Card = ({ children, gradient, style, onClick }: CardProps) => (
  <GlassCard
    variant={gradient ? "hero" : "panel"}
    onClick={onClick}
    style={{
      marginBottom: 10,
      minWidth: 0,
      ...style,
    }}
  >
    {children}
  </GlassCard>
);
