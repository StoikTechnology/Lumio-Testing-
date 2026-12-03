import { C } from "@/shared/constants/theme";

interface MKPillProps {
  label: string;
  active: boolean;
  onClick: () => void;
  suc?: boolean;
}

export default function MkPill({
  label,
  active,
  onClick,
  suc = false,
}: MKPillProps) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "5px 12px",
        borderRadius: 7,
        border: `1.5px solid ${active ? (suc ? C.sucB : C.lv2) : C.border2}`,
        background: active ? (suc ? C.sucBg : C.lvL) : "#fff",
        color: active ? (suc ? C.suc : C.rp) : C.t3,
        fontSize: 11,
        fontWeight: active ? 600 : 400,
        cursor: "pointer",
        fontFamily: "inherit",
        whiteSpace: "nowrap",
        transition: "all .15s",
      }}
    >
      {label}
    </button>
  );
}
