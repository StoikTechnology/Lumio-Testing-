import { assetUrl } from "@/shared/lib/assetUrl";
import { useEffect, useState } from "react";
import { C } from "@/shared/constants/theme";
import contactSheet from "@/assets/img/contacts/lumio-team-contact-sheet.webp";

interface CallOverlayProps {
  type: string;
  contactName?: string;
  contactRole?: string;
  contactPhoto?: string;
  onEnd?: () => void;
}

export default function CallOverlay({ type, contactName = "Sarah Anderson", contactRole = "Senior Finance Analyst · Lumio Finance", contactPhoto = "0% 0%", onEnd }: CallOverlayProps) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTime((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const mm = String(Math.floor(time / 60)).padStart(2, "0"),
    ss = String(time % 60).padStart(2, "0");
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(26,0,64,.88)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 300,
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div
          style={{
            width: 80,
            height: 80,
            borderRadius: "50%",
          backgroundImage: `url(${assetUrl(contactSheet)})`,
          backgroundSize: "200% 200%",
          backgroundPosition: contactPhoto,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            fontWeight: 700,
            color: "#fff",
            fontFamily: "'Sora',sans-serif",
            margin: "0 auto 16px",
          }}
        >
        </div>
        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 20,
            fontWeight: 700,
            color: "#fff",
            marginBottom: 4,
          }}
        >
          {contactName}
        </div>
        <div
          style={{
            fontSize: 12,
            color: "rgba(196,181,253,.7)",
            marginBottom: 8,
          }}
        >
          {contactRole}
        </div>
        <div
          style={{
            fontSize: 14,
            color: "rgba(196,181,253,.9)",
            marginBottom: 32,
            fontFamily: "'Sora',sans-serif",
          }}
        >
          {mm}:{ss}
        </div>
        {type === "video" && (
          <div
            style={{
              width: 280,
              height: 160,
              background: "rgba(255,255,255,.06)",
              borderRadius: 12,
              border: "1px solid rgba(196,181,253,.2)",
              marginBottom: 24,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "rgba(196,181,253,.4)",
            }}
          >
            <i className="ti ti-video-off" style={{ fontSize: 28 }} />
          </div>
        )}
        <div style={{ display: "flex", gap: 16, justifyContent: "center" }}>
          {[
            { icon: "ti-microphone", label: "Mute" },
            {
              icon: "ti-volume",
              label: "Speaker",
            },
            { icon: "ti-screen-share", label: "Share" },
          ].map((b) => (
            <div key={b.label} style={{ textAlign: "center" }}>
              <button
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,.12)",
                  border: "none",
                  cursor: "pointer",
                  color: "#fff",
                  fontSize: 18,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i className={`ti ${b.icon}`} />
              </button>
              <div
                style={{
                  fontSize: 9,
                  color: "rgba(196,181,253,.6)",
                  marginTop: 4,
                }}
              >
                {b.label}
              </div>
            </div>
          ))}
          <div style={{ textAlign: "center" }}>
            <button
              onClick={onEnd}
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                background: C.dan,
                border: "none",
                cursor: "pointer",
                color: "#fff",
                fontSize: 18,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i className="ti ti-phone-off" />
            </button>
            <div
              style={{
                fontSize: 9,
                color: "rgba(196,181,253,.6)",
                marginTop: 4,
              }}
            >
              End
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
