import { assetUrl } from "@/shared/lib/assetUrl";
import { Pill } from "@/shared/ui/Pill";
import { GlassCard } from "./glass/GlassCard";
import { GlassIcon } from "./glass/GlassIcon";
import anikaLogo from "@/assets/logo/AnikaLogo.webp";

interface AnikaBarProps {
  msg: string;
}

export function AnikaBar({ msg }: AnikaBarProps) {
  return (
    <GlassCard
      variant="tile"
      style={{
        borderRadius: 11,
        padding: "11px 13px",
        marginBottom: 10,
        background:
          "linear-gradient(135deg, rgba(237,233,254,.42), rgba(221,214,254,.22))",
        border: "1px solid rgba(196,181,253,.36)",
      }}
      contentStyle={{
        display: "flex",
        alignItems: "center",
        gap: 11,
      }}
    >
      <GlassIcon
        size={36}
        radius={9}
        style={{
          background: "rgba(255,255,255,.92)",
          border: "1px solid rgba(167,139,250,.32)",
          boxShadow: "0 3px 10px rgba(79,45,145,.10)",
        }}
      >
        <img
          src={assetUrl(anikaLogo)}
          alt="Anika AI"
          style={{ width: 32, height: 32, objectFit: "contain", display: "block" }}
        />
      </GlassIcon>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "rgba(24,14,52,.92)",
          }}
        >
          Anika AI is tracking your repayment information
        </div>

        <div
          style={{
            fontSize: 9,
            color: "rgba(62,45,105,.72)",
            marginTop: 2,
          }}
        >
          {msg}
        </div>
      </div>

      <Pill label="On track" v="pg" icon="ti-circle-check" />
    </GlassCard>
  );
}
