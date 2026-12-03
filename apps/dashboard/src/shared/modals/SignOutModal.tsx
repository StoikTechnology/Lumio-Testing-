import { ModalShell } from "@/shared/ui/ModalShell";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { GlassButton } from "@/shared/ui/glass";
import { assetUrl } from "@/shared/lib/assetUrl";
import lumioLogo from "@/assets/logo/LumioLogo_desktop.webp";

interface SignOutModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export default function SignOutModal({
  onConfirm,
  onCancel,
}: SignOutModalProps) {
  return (
    <ModalShell
      onClose={onCancel}
      style={{
        maxWidth: 390,
        padding: 22,
        background: "linear-gradient(155deg,#FFFFFF 0%,#FBFAFF 65%,#F2F0FF 100%)",
        border: "1px solid rgba(210,204,245,.85)",
        boxShadow: "inset 0 1px 0 #fff,0 24px 70px rgba(36,29,88,.2)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottom: "1px solid #EEEAF8" }}>
        <img src={assetUrl(lumioLogo)} alt="Lumio Finance" style={{ display: "block", width: 112, height: 36, objectFit: "contain", objectPosition: "left center" }} />
        <span style={{ color: "#77718D", fontSize: 9, fontWeight: 750, letterSpacing: ".1em", textTransform: "uppercase" }}>Member space</span>
      </div>

      <div role="img" aria-label="A member heading through an open doorway" style={{ display: "grid", placeItems: "center", height: 105, margin: "15px 0 12px", overflow: "hidden", border: "1px solid #EAE6FB", borderRadius: 17, background: "radial-gradient(circle at 50% 38%,#FFFFFF 0%,#F0EDFF 70%,#E7E9FF 100%)" }}>
        <svg width="200" height="108" viewBox="0 0 200 108" fill="none" aria-hidden="true">
          <ellipse cx="102" cy="95" rx="65" ry="7" fill="#D9D4F2" />
          <path d="M127 88V23c0-4 3-7 7-7h25c4 0 7 3 7 7v65" stroke="#6E55D9" strokeWidth="4" strokeLinecap="round" />
          <path d="M127 88h47M136 23h20v65h-20" fill="#DDD8F7" />
          <path d="M137 26h17v59h-17" fill="#FBFAFF" />
          <circle cx="149" cy="56" r="2" fill="#7959E8" />
          <path d="M126 24 109 31v54l17 3V24Z" fill="#A99AEF" stroke="#6E55D9" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="83" cy="44" r="9" fill="#F2B69A" />
          <path d="M75 43c1-10 17-13 19-1-6-2-11-2-19 1Z" fill="#31285B" />
          <path d="M75 58c4-5 14-6 19 0l5 18-6 3-2-10-1 23H75l3-23-4 10-6-3 7-18Z" fill="#5D52D7" />
          <path d="m76 90-2 5h10l2-5m4 0v5h10l-4-5" stroke="#29234A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m100 56 12-6m-12 14 12-6" stroke="#8D78E7" strokeWidth="3" strokeLinecap="round" />
          <path d="m105 42 2 4 4 2-4 2-2 4-2-4-4-2 4-2 2-4Z" fill="#F2B94B" />
        </svg>
      </div>

      <div
        style={{
          fontFamily: "'Sora',sans-serif",
          fontSize: 20,
          fontWeight: 800,
          color: "#171533",
          letterSpacing: "-0.03em",
          marginBottom: 8,
        }}
      >
        Sign out of Lumio?
      </div>

      <div
        style={{
          fontSize: 13,
          color: "#625D78",
          lineHeight: 1.55,
          marginBottom: 20,
          fontWeight: 500,
        }}
      >
        You'll need to verify your identity again when you next sign in. Your
        session will be cleared.
      </div>

      <div style={{ display: "flex", gap: 12 }}>
        <OutlineButton
          onClick={onCancel}
          style={{
            flex: 1,
            padding: "12px 10px",
            borderRadius: 14,
            fontSize: 13,
            fontWeight: 800,
            justifyContent: "center",
            color: "#403A59",
            background: "#fff",
            border: "1px solid #DDD8EE",
          }}
        >
          Stay signed in
        </OutlineButton>

        <GlassButton
          variant="danger"
          onClick={onConfirm}
          style={{
            flex: 1,
            padding: "12px 10px",
            borderRadius: 14,
            fontSize: 13,
            fontWeight: 800,
            color: "#fff",
            background: "linear-gradient(135deg,#6848D8,#4B45BC)",
            border: "1px solid #6049CE",
          }}
        >
          <i className="ti ti-door-exit" style={{ fontSize: 15 }} />
          Sign out
        </GlassButton>
      </div>
    </ModalShell>
  );
}
