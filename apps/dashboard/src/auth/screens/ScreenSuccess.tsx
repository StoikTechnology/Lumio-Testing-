import { C } from "@/shared/constants/theme";
import { LoginMethod } from "@/auth/types";

interface ScreenSuccessProps {
  loginMethod: LoginMethod;
  onEnter: () => void;
  /** Replaces the default confirmation list, for example to say the application was added. */
  checks?: { icon: string; label: string }[];
}

export function ScreenSuccess({ loginMethod, onEnter, checks }: ScreenSuccessProps) {
  const glassCard = {
    background: "rgba(255,255,255,.72)",

    border: "1px solid rgba(0,0,0,.04)",

    boxShadow: `
      0 2px 8px rgba(0,0,0,.03),
      0 12px 30px rgba(0,0,0,.025)
    `,

    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
  };

  const glassPill = {
    background:
      "linear-gradient(180deg, rgba(255,255,255,.58), rgba(255,255,255,.34))",

    border: "1px solid rgba(232,232,240,.85)",

    boxShadow: `
    inset 0 1px 0 rgba(255,255,255,.92),
    inset 0 -1px 0 rgba(225,225,235,.65),
    0 4px 12px rgba(15,23,42,.025)
  `,

    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
  };

  const primaryButton = {
    width: "100%",
    padding: 12,
    borderRadius: 14,
    border: "1px solid rgba(255,255,255,.35)",
    background:
      "linear-gradient(135deg, #7C3AED 0%, #7C3AED 52%, #A855F7 100%)",
    boxShadow:
      "0 14px 30px rgba(91,33,182,.22), inset 0 1px 0 rgba(255,255,255,.28)",
    color: "#fff",
    fontSize: 13,
    fontWeight: 750,
    fontFamily: "inherit",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
        }}
      >
        <div
          style={{
            ...glassCard,
            width: "100%",
            padding: "32px 22px 24px",
            borderRadius: 28,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 24,
              right: 24,
              height: 1,

              background:
                "linear-gradient(90deg, transparent, rgba(255,255,255,.95), transparent)",

              pointerEvents: "none",
            }}
          />
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: "linear-gradient(135deg,#7C3AED,#A855F7)",
              border: "2px solid rgba(255,255,255,.9)",
              boxShadow: "0 14px 34px rgba(91,33,182,.28)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 22px",
            }}
          >
            <span
              style={{
                color: "#fff",
                fontSize: 34,
                fontWeight: 900,
                lineHeight: 1,
              }}
            >
              ✓
            </span>
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 24,
              fontWeight: 750,
              color: C.t1,
              letterSpacing: "-0.03em",
              marginBottom: 8,
            }}
          >
            You're signed in
          </div>

          <div
            style={{
              fontSize: 13,
              color: "rgba(64,64,80,.58)",
              marginBottom: 26,
            }}
          >
            Your account is ready.
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              width: "100%",
              marginBottom: 26,
            }}
          >
            {(checks ?? [
              { icon: "ti-user-check", label: "Identity verified" },
              {
                icon: "ti-shield-check",
                label: `Signed in via ${loginMethod}`,
              },
              {
                icon: "ti-lock",
                label: "Secure sign in",
              },
            ]).map((b) => (
              <div
                key={b.label}
                style={{
                  ...glassPill,
                  position: "relative",
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  padding: "11px 16px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 750,
                  color: C.t1,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 22,
                    right: 22,
                    height: 1,
                    background:
                      "linear-gradient(90deg, transparent, rgba(255,255,255,.95), transparent)",
                    pointerEvents: "none",
                  }}
                />

                <i
                  className={`ti ${b.icon}`}
                  style={{
                    fontSize: 13,
                    color: C.rp,
                    lineHeight: 1,
                    flexShrink: 0,
                  }}
                />
                {b.label}
              </div>
            ))}
          </div>

          <button onClick={onEnter} style={primaryButton}>
            <i className="ti ti-layout-dashboard" style={{ fontSize: 15 }} />
            Open my dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
