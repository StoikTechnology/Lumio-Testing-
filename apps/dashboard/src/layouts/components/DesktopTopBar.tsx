import { C } from "@/shared/constants/theme";
import { PageKey } from "@/navigation/pageMap";
import { GlassTopBar } from "@/shared/ui/glass";
import { Bell, MessageSquareText, Search } from "lucide-react";
import { useMemberIdentity } from "@/shared/member/MemberContext";

interface DesktopTopBarProps {
  active: PageKey;
  setActive: (page: PageKey) => void;
  isTablet: boolean;
  isTabletPortrait: boolean;
}

export function DesktopTopBar({
  active,
  setActive,
  isTablet,
  isTabletPortrait,
}: DesktopTopBarProps) {
  const identity = useMemberIdentity();
  return (
    <GlassTopBar
        variant="desktop"
        style={{
          position: "relative",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 3,
          margin: isTablet ? "10px 12px 0" : "12px 18px 0",
          padding: isTablet ? "13px 16px" : "14px 20px",
          minHeight: 78,
          borderRadius: 22,
          background: "linear-gradient(120deg,rgba(255,255,255,.94),rgba(248,247,255,.88))",
          border: "1px solid rgba(255,255,255,.95)",
          boxShadow: "0 10px 30px rgba(48,39,99,.07), inset 0 1px 0 rgba(255,255,255,.95)",
        }}
      >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          minWidth: 0,
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontSize: 11,
              color: C.rp,
              fontWeight: 700,
              marginBottom: 3,
              letterSpacing: ".02em",
            }}
          >
            Welcome back, {identity.firstName}
          </div>

          <h2
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: isTablet ? 21 : 24,
              fontWeight: 700,
              color: C.t1,
              margin: 0,
              letterSpacing: "-.03em",
              lineHeight: 1.05,
            }}
          >
            {active}
          </h2>
        </div>

        <div
          style={{
            display: "flex",
            gap: 6,
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          {!isTabletPortrait && (
            <div
              style={{
                fontSize: 12,
                color: C.t2,
                fontWeight: 600,
                padding: "9px 14px",
                borderRadius: 13,
                background: "rgba(255,255,255,.58)",
                border: "1px solid rgba(255,255,255,.78)",
              }}
            >
              {new Date().toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "")}
            </div>
          )}

            {[
            { Icon: Search, label: "Search", action: undefined },
            { Icon: Bell, label: "Notifications", action: () => setActive("Notifications"), dot: true },
            { Icon: MessageSquareText, label: "Messages", action: () => setActive("Messaging"), dot: true },
          ].map(({ Icon, label, action, dot }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              onClick={action}
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                background: "rgba(255,255,255,.62)",
                backdropFilter: "blur(24px) saturate(210%)",
                WebkitBackdropFilter: "blur(24px) saturate(210%)",
                border: "1px solid rgba(255,255,255,.85)",
                boxShadow:
                  "0 8px 20px rgba(91,33,182,.055), inset 0 1px 0 rgba(255,255,255,.58)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: action ? "pointer" : "default",
                color: C.rp,
                position: "relative",
                fontFamily: "inherit",
              }}
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              {dot && (
                <span
                  style={{
                    position: "absolute",
                    top: 4,
                    right: 4,
                    width: 6,
                    height: 6,
                    background: C.dan,
                    borderRadius: "50%",
                    border: "1.5px solid rgba(255,255,255,.9)",
                    boxShadow: "0 0 0 3px rgba(239,68,68,.12)",
                  }}
                />
              )}
            </button>
          ))}
        </div>
      </div>
    </GlassTopBar>
  );
}
