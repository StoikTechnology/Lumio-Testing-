import { assetUrl } from "@/shared/lib/assetUrl";
import LumioAppIcon from "@/assets/logo/LumioBrandIcon.png";
import AnikaMark from "@/assets/logo/AnikaLogo.webp";
import { C } from "@/shared/constants/theme";
import { NAV_ITEMS } from "@/navigation/navItems";
import { PageKey } from "@/navigation/pageMap";
import { GlassSidebar } from "@/shared/ui/glass/GlassSidebar";
import NewApplicationModal from "@/shared/modals/NewApplicationModal";
import { useState } from "react";
import {
  Bell, CalendarClock, ChartNoAxesCombined, CarFront, FolderOpen, GraduationCap,
  LayoutDashboard, MessagesSquare, Settings, ShieldCheck, Sparkles, UserRound,
  Wallet,
} from "lucide-react";
import { useMemberIdentity } from "@/shared/member/MemberContext";

const NAV_ICONS = {
  Overview: LayoutDashboard,
  "My Profile": UserRound,
  "My Loans": Wallet,
  "Financial Position": ChartNoAxesCombined,
  "My Compliance": ShieldCheck,
  "Loan Repayments": CalendarClock,
  "Anika Optimiser": Sparkles,
  Notifications: Bell,
  Messaging: MessagesSquare,
  "My Hub": GraduationCap,
  "My Documents": FolderOpen,
  Settings,
  "Vehicle Marketplace": CarFront,
} as const;

interface DesktopSidebarProps {
  active: PageKey;
  setActive: (page: PageKey) => void;
  isTablet: boolean;
  isTabletPortrait: boolean;
  sidebarW: number;
  onSignOutClick: () => void;
}

export function DesktopSidebar({
  active,
  setActive,
  isTablet,
  isTabletPortrait,
  sidebarW,
  onSignOutClick,
}: DesktopSidebarProps) {
  const identity = useMemberIdentity();
  const [showNewApplication, setShowNewApplication] = useState(false);

  return (
    <GlassSidebar
      style={{
        width: sidebarW,
        height: "calc(100dvh - 24px)",
        margin: isTabletPortrait ? "10px 0 10px 8px" : "12px 0 12px 12px",
        padding: isTablet ? "14px 8px" : "16px 10px",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: 54,
          height: 54,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0 auto 22px",
          borderRadius: 17,
          background: "#FFFFFF",
          border: "1px solid rgba(226,232,240,.9)",
          boxShadow: "0 8px 24px rgba(10,15,44,.06), inset 0 1px 0 #FFFFFF",
          overflow: "hidden",
          flexShrink: 0,
        }}
      >
        <img
          src={assetUrl(LumioAppIcon)}
          alt="Lumio Finance"
          style={{
            width: 39,
            height: 39,
            display: "block",
            objectFit: "contain",
          }}
        />
      </div>

      {!isTablet && (
        <div
          style={{
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: ".12em",
            color: "rgba(92,70,135,.46)",
            padding: "0 10px",
            marginTop: 0,
            marginBottom: 10,
            textTransform: "uppercase",
          }}
        >
          Dashboard
        </div>
      )}
      <nav
        className="sidebar-nav-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: isTablet ? 8 : 4,
          overflowY: "auto",
          overflowX: "hidden",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
        }}
      >
        {NAV_ITEMS.map((item) => {
          const on = active === item.k;
          const Icon = NAV_ICONS[item.k];

          return (
            <button
              key={item.k}
              type="button"
              aria-current={on ? "page" : undefined}
              title={isTablet ? item.k : undefined}
              onClick={() => setActive(item.k)}
              style={{
                width: "100%",
                minHeight: isTablet ? 42 : 36,
                display: "flex",
                alignItems: "center",
                justifyContent: isTablet ? "center" : "flex-start",
                gap: isTablet ? 0 : 9,
                padding: isTablet ? "8px 0" : "8px 10px",
                borderRadius: 13,
                border: on
                  ? "1px solid rgba(255,255,255,.9)"
                  : "1px solid transparent",
                background: on
                  ? "linear-gradient(135deg, rgba(255,255,255,.86), rgba(246,241,255,.72))"
                  : "transparent",
                boxShadow: on
                  ? "0 10px 26px rgba(91,33,182,.12), inset 0 1px 0 rgba(255,255,255,.95)"
                  : "none",
                cursor: "pointer",
                fontSize: 11.5,
                fontWeight: on ? 750 : 600,
                color: on ? "#4C1D95" : "rgba(80,58,128,.72)",
                textAlign: isTablet ? "center" : "left",
                fontFamily: "inherit",
                position: "relative",
                whiteSpace: "nowrap",
                transition: "all .16s ease",
              }}
            >
              {on && !isTablet && (
                <span
                  style={{
                    position: "absolute",
                    left: 6,
                    top: "50%",
                    transform: "translateY(-50%)",
                    width: 4,
                    height: 18,
                    background: "linear-gradient(180deg,#A855F7,#7C3AED)",
                    borderRadius: 999,
                  }}
                />
              )}

              {item.k === "Anika Optimiser" ? (
                <img
                  src={assetUrl(AnikaMark)}
                  alt=""
                  aria-hidden="true"
                  style={{
                    width: 21,
                    height: 21,
                    objectFit: "contain",
                    flexShrink: 0,
                    marginLeft: isTablet ? 0 : on ? 6 : -2,
                  }}
                />
              ) : <Icon
                size={17}
                strokeWidth={on ? 2.2 : 1.9}
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                  marginLeft: isTablet ? 0 : on ? 8 : 0,
                  color: on ? "#7C3AED" : "rgba(111,86,157,.78)",
                }}
              />}

              {!isTablet && (
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {item.k}
                </span>
              )}

              {item.badge && (
                <span
                  style={{
                    background: "linear-gradient(135deg,#EF4444,#B91C1C)",
                    color: "#fff",
                    fontSize: 9,
                    fontWeight: 800,
                    borderRadius: 999,
                    minWidth: 18,
                    height: 18,
                    padding: "0 5px",
                    marginLeft: isTablet ? 0 : "auto",
                    position: isTablet ? "absolute" : "static",
                    top: isTablet ? 2 : undefined,
                    right: isTablet ? 8 : undefined,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => setShowNewApplication(true)}
        title={isTablet ? "New Application" : undefined}
        style={{
          width: "100%",
          minHeight: 42,
          display: "flex",
          alignItems: "center",
          justifyContent: isTablet ? "center" : "flex-start",
          gap: isTablet ? 0 : 9,
          padding: isTablet ? "8px 0" : "9px 10px",
          marginTop: 8,
          border: "1px solid rgba(111,86,157,.13)",
          borderRadius: 13,
          background: "linear-gradient(120deg,#6845D8,#3868F5)",
          color: "#fff",
          boxShadow: "0 8px 18px rgba(73,67,180,.18), inset 0 1px 0 rgba(255,255,255,.24)",
          fontFamily: "inherit",
          fontSize: 11.5,
          fontWeight: 750,
          cursor: "pointer",
          flexShrink: 0,
        }}
      >
        <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1, marginRight: isTablet ? 0 : 1 }}>＋</span>
        {!isTablet && "New Application"}
      </button>

      <div
        style={{
          marginTop: "auto",
          paddingTop: 14,
          borderTop: "1px solid rgba(139,92,246,.14)",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: isTablet ? "center" : "flex-start",
            gap: isTablet ? 0 : 10,
            padding: isTablet ? "10px 0" : "12px 12px",
            borderRadius: 18,
            background: "rgba(255,255,255,.28)",
            border: "1px solid rgba(255,255,255,.42)",
            marginBottom: 8,
          }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: "50%",
              background: "linear-gradient(135deg,#7C3AED,#A855F7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 10,
              fontWeight: 700,
              color: "#fff",
              fontFamily: "'Sora',sans-serif",
              flexShrink: 0,
            }}
          >
            {identity.initials}
          </div>

          {!isTablet && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: C.t1 }}>
                {identity.fullName}
              </div>
              <div style={{ fontSize: 9, color: C.t4 }}>{identity.tier} · {identity.memberId}</div>
            </div>
          )}
        </div>

        <button
          onClick={onSignOutClick}
          title={isTablet ? "Sign out" : undefined}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: isTablet ? "center" : "flex-start",
            gap: isTablet ? 0 : 8,
            padding: isTablet ? "10px 0" : "10px 12px",
            border: "1px solid transparent",
            background: "transparent",
            cursor: "pointer",
            fontSize: 12,
            color: C.dan,
            borderRadius: 9,
            fontFamily: "inherit",
          }}
        >
          <i className="ti ti-logout" style={{ fontSize: 13 }} />
          {!isTablet && "Sign out"}
        </button>
      </div>
      {showNewApplication && <NewApplicationModal onClose={() => setShowNewApplication(false)} />}
    </GlassSidebar>
  );
}
