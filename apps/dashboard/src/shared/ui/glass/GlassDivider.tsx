import { CSSProperties } from "react";

interface GlassDividerProps {
  style?: CSSProperties;
}

export function GlassDivider({ style }: GlassDividerProps) {
  return (
    <div
      style={{
        width: "100%",
        height: 1,
        margin: "10px 0",
        background:
          "linear-gradient(90deg, transparent, rgba(255,255,255,.46), transparent)",
        ...style,
      }}
    />
  );
}
