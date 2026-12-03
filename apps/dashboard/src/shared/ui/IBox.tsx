import { CSSProperties } from "react";
import { GlassIcon } from "./glass/GlassIcon";

interface IBoxProps {
  icon?: string;
  color?: string;
  bg?: string;
  sz?: number;
  style?: CSSProperties;
}

export function IBox({
  icon,
  color = "rgba(91,33,182,.96)",
  bg,
  sz = 34,
  style,
}: IBoxProps) {
  return (
    <GlassIcon
      size={sz}
      radius={9}
      style={{
        background:
          bg ??
          "linear-gradient(180deg, rgba(255,255,255,.20), rgba(255,255,255,.08))",
        border: `1px solid ${color}30`,
        ...style,
      }}
    >
      {icon && (
        <i
          className={`ti ${icon}`}
          style={{
            fontSize: sz * 0.47,
            color,
          }}
        />
      )}
    </GlassIcon>
  );
}
