import { C } from "@/shared/constants/theme";

interface AnalystBannerProps {
  onClose: () => void;
}

export default function AnalystBanner({ onClose }: AnalystBannerProps) {
  return (
    <div
      style={{
        background: "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
        border: `1.5px solid ${C.lv2}`,
        borderRadius: 14,
        padding: "16px 18px",
        marginBottom: 18,
        display: "flex",
        gap: 14,
        alignItems: "flex-start",
        position: "relative",
      }}
    >
      <button
        onClick={onClose}
        style={{
          position: "absolute",
          top: 10,
          right: 12,
          background: "transparent",
          border: "none",
          cursor: "pointer",
          color: C.t4,
          fontSize: 18,
          lineHeight: 1,
        }}
      >
        ×
      </button>
      <div style={{ position: "relative", flexShrink: 0 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            background: "linear-gradient(135deg,#0369A1,#38BDF8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 13,
            fontWeight: 700,
            color: "#fff",
            fontFamily: "'Sora',sans-serif",
          }}
        >
          SA
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 1,
            right: 1,
            width: 11,
            height: 11,
            borderRadius: "50%",
            background: C.suc,
            border: "2px solid #fff",
          }}
        />
      </div>
      <div style={{ flex: 1 }}>
        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 13,
            fontWeight: 700,
            color: C.t1,
            marginBottom: 1,
          }}
        >
          Sarah Anderson{" "}
          <span style={{ fontSize: 9, color: C.t3, fontWeight: 400 }}>
            · Senior Finance Analyst
          </span>
        </div>
        <div style={{ fontSize: 10, color: C.t3, marginBottom: 10 }}>
          Lumio Financial Services · Online now
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a
            href="tel:0412999333"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 12px",
              borderRadius: 8,
              background: C.sucBg,
              border: `1px solid ${C.sucB}`,
              color: C.suc,
              fontSize: 11,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <i className="ti ti-phone" style={{ fontSize: 12 }} />
            0412 999 333
          </a>
          <a
            href="mailto:sarah.anderson@lumio.com.au"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 12px",
              borderRadius: 8,
              background: C.infBg,
              border: `1px solid ${C.infB}`,
              color: C.inf,
              fontSize: 11,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <i className="ti ti-mail" style={{ fontSize: 12 }} />
            sarah.anderson@lumio.com.au
          </a>
          <a
            href="#"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 12px",
              borderRadius: 8,
              background: C.lvL,
              border: `1px solid ${C.lv2}`,
              color: C.rp,
              fontSize: 11,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <i className="ti ti-calendar" style={{ fontSize: 12 }} />
            Book a call
          </a>
        </div>
      </div>
    </div>
  );
}
