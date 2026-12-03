import { CSSProperties, ReactNode } from "react";

interface SLProps {
  children: ReactNode;
  style?: CSSProperties;
}

export function SL({ children, style }: SLProps) {
  return (
    <div
      style={{
        fontSize: 9,
        fontWeight: 800,
        letterSpacing: ".08em",
        textTransform: "uppercase",
        color: "rgba(62,45,105,.62)",
        marginBottom: 9,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
