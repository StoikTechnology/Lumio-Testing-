import { CSSProperties } from "react";
import { GlassDivider } from "@/shared/ui/glass";

interface DividerProps {
  style?: CSSProperties;
}

export function Divider(props: DividerProps) {
  return <GlassDivider {...props} />;
}
