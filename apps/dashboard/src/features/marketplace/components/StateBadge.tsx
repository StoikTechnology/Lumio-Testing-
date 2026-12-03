import { STATE_COL, STATE_TC } from "@/features/marketplace/constants";
import { C } from "@/shared/constants/theme";

type StateCode = keyof typeof STATE_COL;

interface StateBadgeProps {
  state: StateCode;
}

export default function StateBadge({ state }: StateBadgeProps) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        padding: "2px 8px",
        borderRadius: 5,
        background: STATE_COL[state] || C.lvL,
        color: STATE_TC[state] || C.rp,
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: ".04em",
      }}
    >
      <i className="ti ti-map-pin" style={{ fontSize: 9 }} />
      {state}
    </span>
  );
}
