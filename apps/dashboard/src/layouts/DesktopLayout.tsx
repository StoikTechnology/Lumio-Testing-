import { useEffect, useState } from "react";
import { C } from "@/shared/constants/theme";
import { AuthFlow } from "@/auth";
import { HeroPanel } from "@/auth/components/HeroPanel";

import { PAGE_MAP, PageKey } from "@/navigation/pageMap";
import { PageExampleNotice } from "@/shared/member/MemberContext";
import { BOTTOM_NAV, NAV_ITEMS } from "@/navigation/navItems";
import SignOutModal from "@/shared/modals/SignOutModal";

import { DesktopSidebar } from "@/layouts/components/DesktopSidebar";
import { DesktopTopBar } from "@/layouts/components/DesktopTopBar";
import { LoginMethod } from "@/auth/types";

export type ViewportMode = "desktop" | "tablet" | "mobile";

interface DesktopDashboardProps {
  loginMethod: LoginMethod;
  sessionTime: string;
  onSignOut: () => void;
  viewportMode?: ViewportMode;
}

function DesktopDashboard({
  loginMethod,
  sessionTime,
  onSignOut,
  viewportMode = "desktop",
}: DesktopDashboardProps) {
  const [active, setActive] = useState<PageKey>("Overview");
  const [showSignOut, setShowSignOut] = useState(false);
  const [vw, setVw] = useState(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isTablet = viewportMode === "tablet" || (vw >= 768 && vw < 1180);
  const isTabletPortrait = isTablet && vw < 980;
  const sidebarW = isTablet ? 88 : 224;
  const Page = PAGE_MAP[active];

  return (
    <>
      <div
        style={{
          display: "flex",
          minHeight: "100dvh",
          height: "100dvh",
          background: C.bg,
          fontFamily: "'Inter',sans-serif",
          fontSize: 12,
          overflow: "hidden",
        }}
      >
        <DesktopSidebar
          active={active}
          setActive={setActive}
          isTablet={isTablet}
          isTabletPortrait={isTabletPortrait}
          sidebarW={sidebarW}
          onSignOutClick={() => setShowSignOut(true)}
        />

        <main
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            height: "100%",
            minHeight: 0,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <DesktopTopBar
            active={active}
            setActive={setActive}
            isTablet={isTablet}
            isTabletPortrait={isTabletPortrait}
          />

          <div
            style={{
              padding: isTablet ? "14px 12px 22px" : "16px 18px 18px",
              overflowY: "auto",
              flex: 1,
              minHeight: 0,
              background: "transparent",
              scrollPaddingTop: 16,
              scrollbarGutter: "stable",
            }}
          >
            <PageExampleNotice page={active} />
            <Page
              navigate={setActive}
              loginMethod={loginMethod}
              sessionTime={sessionTime}
              viewportMode={isTablet ? "tablet" : "desktop"}
            />
          </div>
        </main>
      </div>

      {showSignOut && (
        <SignOutModal
          onConfirm={() => {
            setShowSignOut(false);
            onSignOut();
          }}
          onCancel={() => setShowSignOut(false)}
        />
      )}
    </>
  );
}

export {
  C,
  NAV_ITEMS,
  PAGE_MAP,
  BOTTOM_NAV,
  SignOutModal,
  HeroPanel,
  AuthFlow,
  DesktopDashboard,
};
