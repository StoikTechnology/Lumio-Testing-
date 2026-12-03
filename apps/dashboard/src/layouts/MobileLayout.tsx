import { assetUrl } from "@/shared/lib/assetUrl";
import { useEffect, useRef, useState } from "react";
import LumioLogoMobile from "@/assets/logo/LumioBrandIcon.png";
import AnikaLogo from "@/assets/logo/AnikaLogo.webp";
import { C } from "@/shared/constants/theme";
import { PAGE_MAP, PageKey } from "@/navigation/pageMap";
import { PageExampleNotice } from "@/shared/member/MemberContext";
import { LoginMethod } from "@/auth/types";
import { BOTTOM_NAV, NAV_ITEMS, SignOutModal, ViewportMode } from "@/layouts/DesktopLayout";
import { NavItem } from "@/navigation/navItems";
import { GlassCard } from "@/shared/ui/glass/GlassCard";
import { GlassIcon } from "@/shared/ui/glass/GlassIcon";
import { GlassBottomNav, GlassDrawer, GlassTopBar } from "@/shared/ui/glass";
import NewApplicationModal from "@/shared/modals/NewApplicationModal";
import { useMemberIdentity } from "@/shared/member/MemberContext";

function MobileMyHubHeroCard() {
  const identity = useMemberIdentity();
  const stats = [
    { icon: "ti-gift", value: "1,840", label: "Points", color: "#7C3AED" },
    { icon: "ti-star", value: "Gold ✦", label: "Tier", color: "#B45309" },
    { icon: "ti-book", value: "12 read", label: "Articles", color: "#2563EB" },
    { icon: "ti-flame", value: "4 weeks", label: "Streak", color: "#B45309" },
  ];

  return (
    <section className="mobile-custom-hero mobile-custom-myhub-hero">
      <div className="mobile-custom-hero-main">
        <div className="mobile-custom-hero-icon">
          <i className="ti ti-sparkles" />
        </div>
        <div className="mobile-custom-hero-copy">
          <div className="mobile-custom-kicker">MY HUB</div>
          <h2>Welcome to My Hub, {identity.firstName}</h2>
          <p>Your learning, tools and rewards in one place.</p>
        </div>
      </div>
      <div className="mobile-custom-stat-grid">
        {stats.map((item) => (
          <div className="mobile-custom-stat" key={item.label}>
            <i className={`ti ${item.icon}`} style={{ color: item.color }} />
            <strong>{item.value}</strong>
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

interface MobileMarketPlaceHeroCardProps {
  onBudgetClick: () => void;
  onAnalystClick: () => void;
}

function MobileMarketplaceHeroCard({
  onBudgetClick,
  onAnalystClick,
}: MobileMarketPlaceHeroCardProps) {
  return (
    <section className="mobile-custom-hero mobile-custom-market-hero">
      <div className="mobile-custom-hero-main">
        <div className="mobile-custom-hero-icon">
          <i className="ti ti-sparkles" />
        </div>
        <div className="mobile-custom-hero-copy">
          <div className="mobile-custom-kicker">ANIKA AI</div>
          <h2>
            Estimated borrowing power <span>$387,400</span>
          </h2>
          <p>
            <strong>$1,770/wk</strong> weekly budget · 12 of 12 listings are
            within your budget.
          </p>
        </div>
      </div>
      <div className="mobile-custom-actions">
        <button type="button" onClick={onBudgetClick}>
          <i className="ti ti-sparkles" />
          Within budget only
        </button>
        <button type="button" onClick={onAnalystClick}>
          <span>SA</span>
          My Analyst
        </button>
      </div>
      <p className="mobile-custom-note">
        All PPSR checked · 5-star ANCAP rated · Digital service logs
      </p>
    </section>
  );
}

interface MobileDashboardProps {
  loginMethod: LoginMethod;
  sessionTime: string;
  onSignOut: () => void;
  mode?: Extract<ViewportMode, "mobile" | "tablet">;
}

function MobileDashboard({
  loginMethod,
  sessionTime,
  onSignOut,
  mode = "mobile",
}: MobileDashboardProps) {
  const identity = useMemberIdentity();
  const [active, setActive] = useState<PageKey>("Overview");
  const [showMenu, setShowMenu] = useState(false);
  const [showSignOut, setShowSignOut] = useState(false);
  const [showNewApplication, setShowNewApplication] = useState(false);
  const [navTone, setNavTone] = useState<"light" | "dark">("light");
  const [drawerTone, setDrawerTone] = useState<"light" | "dark">("light");
  const [hasPageModal, setHasPageModal] = useState(false);

  const observerRef = useRef<MutationObserver | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

useEffect(() => {
  const isVisible = (el: Element) => {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      Number(style.opacity) !== 0 &&
      rect.width > 100 &&
      rect.height > 100
    );
  };

  const checkModal = () => {
    const modals = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '[role="dialog"], [aria-modal="true"], .modal, .drawer, [style*="position: fixed"]',
      ),
    ).filter((el) => {
      if (el.closest("[data-mobile-shell]")?.querySelector(".liquid-bottom-nav") === el) {
        return false;
      }

      if (el.classList.contains("liquid-bottom-nav")) return false;
      if (el.closest(".liquid-bottom-nav")) return false;
      if (el.closest("[data-mobile-shell] > svg")) return false;

      return isVisible(el);
    });

    setHasPageModal(modals.length > 0);
  };

  checkModal();

  const observer = new MutationObserver(() => {
    requestAnimationFrame(checkModal);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style", "class", "aria-hidden", "role"],
  });

  window.addEventListener("resize", checkModal);

  return () => {
    observer.disconnect();
    window.removeEventListener("resize", checkModal);
  };
}, []);

  const Page = PAGE_MAP[active];

  const PAGE_TITLES: Record<PageKey, string> = {
    Overview: "Overview",
    "My Profile": "My Profile",
    "My Loans": "My Loans",
    "Financial Position": "Finances",
    "My Compliance": "Compliance",
    "Loan Repayments": "Repayments",
    "Anika Optimiser": "Anika AI",
    Notifications: "Notifications",
    Messaging: "Messaging",
    "My Hub": "My Hub",
    "My Documents": "My Documents",
    Settings: "Settings",
    "Vehicle Marketplace": "Marketplace",
  };

  const navigate = (page: PageKey) => {
    setActive(page);
    setShowMenu(false);

    requestAnimationFrame(() => {
      const content = document.querySelector("[data-mobile-content]");
      content?.scrollTo({
        top: 0,
        left: 0,
        behavior: "auto",
      });
    });
  };

  const clickOriginalControl = (labelText: string) => {
    const root = document.querySelector("[data-mobile-content]");
    const normalize = (value: string | null | undefined) =>
      String(value || "")
        .replace(/\s+/g, "")
        .toUpperCase();
    const target = Array.from(
      root?.querySelectorAll<HTMLElement>(
        ".mobile-page-body button, .mobile-page-body a",
      ) || [],
    ).find((el) => normalize(el.textContent).includes(labelText));
    target?.click?.();
  };

  useEffect(() => {
    const root = document.querySelector("[data-mobile-content]");
    if (!root) return;

    const normalize = (value: string | null | undefined) =>
      String(value || "")
        .replace(/\s+/g, "")
        .toUpperCase();

    const cleanup = () => {
      root
        .querySelectorAll(
          ".mobile-hide-original-page-hero, .mobile-score-two-col, .mobile-session-full-row",
        )
        .forEach((el) => {
          el.classList.remove(
            "mobile-hide-original-page-hero",
            "mobile-score-two-col",
            "mobile-session-full-row",
          );
        });
    };

    cleanup();

    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }

    const hideOriginalPageHero = () => {
      if (active !== "My Hub" && active !== "Vehicle Marketplace") return;

      const body = root.querySelector(".mobile-page-body");
      if (!body) return;

      const bodyRect = body.getBoundingClientRect();
      const minWidth = Math.max(260, bodyRect.width * 0.72);

      const matcher =
        active === "My Hub"
          ? (text: string) =>
              text.includes("WELCOMETOMYHUB") &&
              text.includes("1840") &&
              text.includes("GOLD") &&
              text.includes("12READ")
          : (text: string) =>
              text.includes("ANIKAAI") &&
              text.includes("PREAPPROVED") &&
              text.includes("387400") &&
              text.includes("WEEKLYBUDGET");

      const candidates = Array.from(
        body.querySelectorAll("section, article, div"),
      )
        .filter((el) => !el.closest(".mobile-custom-hero"))
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            el,
            rect,
            text: normalize(el.textContent),
            area: rect.width * rect.height,
          };
        })
        .filter(
          ({ rect, text, area }) =>
            matcher(text) &&
            rect.width >= minWidth &&
            rect.height >= 140 &&
            area >= 35000,
        )
        .sort((a, b) => a.area - b.area);

      const originalHero = candidates[0]?.el;
      if (originalHero) {
        originalHero.classList.add("mobile-hide-original-page-hero");
      }
    };

    if (active !== "Overview") {
      const timer = window.setTimeout(hideOriginalPageHero, 0);
      observerRef.current = new MutationObserver(() => {
        window.requestAnimationFrame(hideOriginalPageHero);
      });
      observerRef.current.observe(root, { childList: true, subtree: true });

      return () => {
        window.clearTimeout(timer);
        observerRef.current?.disconnect();
        observerRef.current = null;
        cleanup();
      };
    }

    const findSmallestBlock = (
      matcher: (text: string) => boolean,
      minArea = 2000,
    ) => {
      const candidates = Array.from(
        root.querySelectorAll("div, section, article"),
      )
        .filter((el) => !el.closest("[data-mobile-active-replacement]"))
        .map((el) => {
          const text = normalize(el.textContent);
          const rect = el.getBoundingClientRect();
          return { el, text, area: rect.width * rect.height };
        })
        .filter(({ text, area }) => matcher(text) && area >= minArea)
        .sort((a, b) => a.area - b.area);

      return candidates[0]?.el || null;
    };

    const applyMobileOverviewFix = () => {
      if (root.querySelector(".mobile-active-app-host")) return;

      const sessionBlock = findSmallestBlock(
        (text) =>
          text.includes("THISSESSION") &&
          (text.includes("SSO") || text.includes("TLS1.3")) &&
          text.includes("SESSIONSTARTED"),
        6000,
      );

      if (sessionBlock) {
        sessionBlock.classList.add("mobile-session-full-row");
      }

      const scoreCards = ["EQUIFAX", "ILLION", "ANIKAAI", "LOWRISK"]
        .map((label) => findSmallestBlock((text) => text.includes(label), 2500))
        .filter(Boolean);

      const parentCounts = new Map();
      scoreCards.forEach((card) => {
        const parent = card.parentElement;
        if (!parent) return;
        parentCounts.set(parent, (parentCounts.get(parent) || 0) + 1);
      });

      const scoreParent = Array.from(parentCounts.entries()).sort(
        (a, b) => b[1] - a[1],
      )[0]?.[0];

      if (scoreParent && parentCounts.get(scoreParent) >= 2) {
        scoreParent.classList.add("mobile-score-two-col");
      }
    };

    const timer = window.setTimeout(applyMobileOverviewFix, 0);

    observerRef.current = new MutationObserver(() => {
      window.requestAnimationFrame(applyMobileOverviewFix);
    });
    observerRef.current.observe(root, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(timer);
      observerRef.current?.disconnect();
      observerRef.current = null;
      cleanup();
    };
  }, [active, mode]);

  useEffect(() => {
    let rafId = 0;

    const getLuminance = (r: number, g: number, b: number) => {
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    };

    const parseRgb = (value: string) => {
      const matches = [
        ...String(value).matchAll(
          /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/g,
        ),
      ];

      return matches
        .map((m) => ({
          r: Number(m[1]),
          g: Number(m[2]),
          b: Number(m[3]),
          a: m[4] === undefined ? 1 : Number(m[4]),
        }))
        .filter((c) => c.a > 0.25);
    };

    const getToneFromElement = (el: Element | null): "light" | "dark" => {
      let node = el;

      while (
        node &&
        node !== document.body &&
        node !== document.documentElement
      ) {
        const explicitTone = node.getAttribute?.("data-nav-tone");
        if (explicitTone === "dark" || explicitTone === "light") {
          return explicitTone;
        }

        const style = window.getComputedStyle(node);

        const bgColors = [
          ...parseRgb(style.backgroundColor),
          ...parseRgb(style.backgroundImage),
        ];

        if (bgColors.length) {
          const avg =
            bgColors.reduce((sum, c) => sum + getLuminance(c.r, c.g, c.b), 0) /
            bgColors.length;

          return avg < 0.52 ? "dark" : "light";
        }

        node = node.parentElement;
      }

      return "light";
    };

    const detectNavTone = () => {
      cancelAnimationFrame(rafId);

      rafId = requestAnimationFrame(() => {
        const nav = navRef.current;
        if (!nav) return;

        const rect = nav.getBoundingClientRect();

        const points = [0.22, 0.5, 0.78].map((ratio) => ({
          x: rect.left + rect.width * ratio,
          y: rect.top + rect.height * 0.5,
        }));

        const prevVisibility = nav.style.visibility;
        nav.style.visibility = "hidden";

        const tones = points.map(({ x, y }) => {
          const stack = document.elementsFromPoint(x, y);

          const target =
            stack.find(
              (el) =>
                !el.closest?.(".liquid-bottom-nav") &&
                !el.closest?.("[data-mobile-shell] > svg"),
            ) || document.elementFromPoint(x, y);

          return getToneFromElement(target);
        });

        nav.style.visibility = prevVisibility;

        const darkCount = tones.filter((tone) => tone === "dark").length;
        const nextTone = darkCount >= 2 ? "dark" : "light";

        setNavTone(nextTone);
      });
    };

    const content = document.querySelector("[data-mobile-content]");

    detectNavTone();

    content?.addEventListener("scroll", detectNavTone, { passive: true });
    window.addEventListener("resize", detectNavTone);

    return () => {
      cancelAnimationFrame(rafId);
      content?.removeEventListener("scroll", detectNavTone);
      window.removeEventListener("resize", detectNavTone);
    };
  }, [active, showMenu]);

  const drawerTextColor =
    drawerTone === "dark" ? "rgba(31,16,58,.92)" : "rgba(24,14,52,.98)";

  const drawerSubTextColor =
    drawerTone === "dark" ? "rgba(245,242,255,.72)" : "rgba(62,45,105,.82)";

  const drawerIconColor =
    drawerTone === "dark" ? "rgba(96,78,138,.72)" : "rgba(82,62,135,.90)";
  const drawerActiveColor = drawerTone === "dark" ? "rgba(31,16,58,.96)" : C.rp;

  return (
    <>
      <div
        data-mobile-shell
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100dvh",
          maxHeight: "100dvh",
          maxWidth: mode === "tablet" ? 760 : 430,
          margin: "0 auto",
          background: C.bg,
          fontFamily: "'Inter',sans-serif",
          fontSize: 12,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* ── Top bar ─────────────────────────────────────────────── */}
        <GlassTopBar variant="mobile">
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#0A0F2C",
              border: "1px solid rgba(10,15,44,.12)",
              overflow: "hidden",
            }}
          >
            <img
              src={assetUrl(LumioLogoMobile)}
              alt="Lumio"
              style={{
                width: 40,
                height: 40,
                display: "block",
                objectFit: "contain",
              }}
            />
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 14,
              fontWeight: 800,
              color: C.t1,
              letterSpacing: "-.03em",
            }}
          >
            {PAGE_TITLES[active] || active}
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={() => navigate("Notifications")}
              style={{
                position: "relative",
                background: "rgba(255,255,255,.10)",
                border: "1px solid rgba(255,255,255,.22)",
                backdropFilter: "blur(18px)",
                WebkitBackdropFilter: "blur(18px) saturate(180%)",
                cursor: "pointer",
                width: 38,
                height: 38,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 14,
                boxShadow:
                  "0 8px 18px rgba(91,33,182,.055), inset 0 1px 0 rgba(255,255,255,.55)",
              }}
            >
              <i className="ti ti-bell" style={{ fontSize: 18, color: C.t3 }} />
              <span
                style={{
                  position: "absolute",
                  top: 7,
                  right: 7,
                  width: 7,
                  height: 7,
                  background: C.dan,
                  borderRadius: "50%",
                  border: "1.5px solid rgba(255,255,255,.92)",
                }}
              />
            </button>

            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 11,
                fontWeight: 800,
                color: "#fff",
                fontFamily: "'Sora',sans-serif",
                cursor: "pointer",
                boxShadow: "0 10px 22px rgba(91,33,182,.22)",
              }}
              onClick={() => navigate("My Profile")}
            >
              {identity.initials}
            </div>
          </div>
        </GlassTopBar>

        {/* ── Page content ──────────────────────────────────────────── */}
        <div
          data-mobile-content
          className={`mobile-page-${String(active)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}`}
          style={{
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            overflowY: "auto",
            padding:
              mode === "tablet"
                ? "92px 22px calc(88px + env(safe-area-inset-bottom))"
                : "86px 14px calc(80px + env(safe-area-inset-bottom))",
            scrollPaddingTop: "calc(56px + env(safe-area-inset-top))",
            boxSizing: "border-box",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {active === "My Hub" && <MobileMyHubHeroCard />}
          {active === "Vehicle Marketplace" && (
            <MobileMarketplaceHeroCard
              onBudgetClick={() => clickOriginalControl("WITHINBUDGET")}
              onAnalystClick={() => clickOriginalControl("MYANALYST")}
            />
          )}
          <div className="mobile-page-body">
            <PageExampleNotice page={active} />
            <Page
              navigate={navigate}
              loginMethod={loginMethod}
              sessionTime={sessionTime}
              viewportMode={mode}
            />
          </div>
        </div>

        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id="liquid-distortion">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012 0.04"
              numOctaves="2"
              seed="8"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="18"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
        {/* ── Bottom nav ────────────────────────────────────────────── */}
        {!hasPageModal && (
          <GlassBottomNav ref={navRef} tone={navTone}>
            {BOTTOM_NAV.map((item) => {
              const isActive = item.k === "Menu" ? showMenu : active === item.k;
              return (
                <button
                  key={item.k}
                  onClick={() =>
                    item.k === "Menu"
                      ? (() => {
                          setDrawerTone(navTone);
                          setShowMenu(true);
                        })()
                      : navigate(item.k)
                  }
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    position: "relative",
                    padding: "0 4px",
                    transition: "transform .15s",
                  }}
                  onTouchStart={(e) =>
                    (e.currentTarget.style.transform = "scale(.92)")
                  }
                  onTouchEnd={(e) =>
                    (e.currentTarget.style.transform = "scale(1)")
                  }
                >
                  <div style={{ position: "relative" }}>
                    {isActive && (
                      <span
                        style={{
                          position: "absolute",
                          top: -6,
                          left: "50%",
                          transform: "translateX(-50%)",
                          width: 24,
                          height: 3,
                          borderRadius: 2,
                          background: navTone === "dark" ? "#FFFFFF" : C.rp,
                          boxShadow:
                            navTone === "dark"
                              ? "0 0 10px rgba(255,255,255,.55)"
                              : "0 0 10px rgba(109,40,217,.25)",
                        }}
                      />
                    )}
                    {item.k === "Anika Optimiser" ? (
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <img
                          src={assetUrl(AnikaLogo)}
                          alt="Anika"
                          style={{
                            width: 34,
                            height: "100%",
                            objectFit: "contain",
                            display: "block",
                            filter: isActive
                              ? navTone === "dark"
                                ? "drop-shadow(0 0 8px rgba(255,255,255,.55))"
                                : "drop-shadow(0 0 8px rgba(109,40,217,.25))"
                              : navTone === "dark"
                                ? "brightness(1.25) drop-shadow(0 1px 2px rgba(0,0,0,.35))"
                                : "drop-shadow(0 1px 1px rgba(255,255,255,.65))",
                            opacity: isActive
                              ? 1
                              : navTone === "dark"
                                ? 0.9
                                : 0.82,
                          }}
                        />
                      </div>
                    ) : (
                      <i
                        className={`ti ${item.i}`}
                        style={{
                          fontSize: 25,
                          color: isActive
                            ? navTone === "dark"
                              ? "#FFFFFF"
                              : "#7C3AED"
                            : navTone === "dark"
                              ? "rgba(255,255,255,0.82)"
                              : "rgba(55,30,90,0.84)",
                          textShadow:
                            navTone === "dark"
                              ? "0 1px 4px rgba(0,0,0,.45), 0 0 10px rgba(255,255,255,.18)"
                              : "0 1px 2px rgba(255,255,255,.5)",
                          filter:
                            navTone === "dark"
                              ? "drop-shadow(0 1px 2px rgba(0,0,0,.35))"
                              : "drop-shadow(0 1px 1px rgba(255,255,255,.65))",
                          display: "block",
                        }}
                      />
                    )}
                    {item.badge && !isActive && (
                      <span
                        style={{
                          position: "absolute",
                          top: item.k === "Anika Optimiser" ? 1 : -5,
                          right: item.k === "Anika Optimiser" ? -2 : -8,
                          width: 14,
                          height: 14,
                          background: "#7C3AED",
                          borderRadius: "50%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 8,
                          color: "#fff",
                          fontWeight: 700,
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </GlassBottomNav>
        )}

        {/* ── Full menu drawer ──────────────────────────────────────── */}
        {showMenu && (
          <GlassDrawer
              open={showMenu}
              onClose={() => setShowMenu(false)}
              maxWidth={mode === "tablet" ? 760 : 430}
              panelRef={drawerRef}
              overlayRef={overlayRef}
            >
              {/* Handle */}
              <div
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  background: C.border2,
                  margin: "0 auto 16px",
                }}
              />
              {/* User chip */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "12px 20px 16px",
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#fff",
                    fontFamily: "'Sora',sans-serif",
                    flexShrink: 0,
                  }}
                >
                  {identity.initials}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "'Sora',sans-serif",
                      fontSize: 15,
                      fontWeight: 700,
                      color: drawerTextColor,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {identity.fullName}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: drawerSubTextColor,
                      fontWeight: 600,
                      textShadow:
                        drawerTone === "dark"
                          ? "none"
                          : "0 1px 1px rgba(255,255,255,.35)",
                    }}
                  >
                    {identity.tierLong} · {identity.memberId}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setShowMenu(false);
                    setShowSignOut(true);
                  }}
                  style={{
                    marginLeft: "auto",
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "6px 12px",
                    borderRadius: 8,
                    background:
                      "linear-gradient(180deg, rgba(255,255,255,.32), rgba(255,255,255,.14))",
                    backdropFilter: "blur(22px) saturate(180%)",
                    WebkitBackdropFilter: "blur(22px) saturate(180%)",
                    border:
                      drawerTone === "dark"
                        ? "1px solid rgba(255,255,255,.30)"
                        : "1px solid rgba(255,255,255,.42)",
                    boxShadow: `
                    inset 0 1px 0 rgba(255,255,255,.65),
                    0 8px 18px rgba(120,70,160,.07)
                  `,
                    color: drawerTextColor,
                    fontSize: 10,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontFamily: "inherit",
                    flexShrink: 0,
                  }}
                >
                  <i
                    className="ti ti-logout"
                    style={{
                      fontSize: 12,
                      color: drawerIconColor,
                    }}
                  />{" "}
                  Sign out
                </button>
              </div>
              {/* Compact two column mobile navigation */}
              <button
                type="button"
                onClick={() => { setShowMenu(false); setShowNewApplication(true); }}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 9,
                  width: "calc(100% - 32px)", minHeight: 48, margin: "14px 16px 0", padding: "10px 14px",
                  border: 0, borderRadius: 14, background: "linear-gradient(120deg,#6845D8,#3868F5)",
                  color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 750,
                  boxShadow: "0 8px 18px rgba(73,67,180,.18)", cursor: "pointer",
                }}
              >
                <i className="ti ti-file-plus" aria-hidden="true" /> New Application
              </button>
              <div
                className="mobile-more-grid"
                style={{
                  padding: "14px 16px 18px",
                  display: "grid",
                  gridTemplateColumns:
                    mode === "tablet"
                      ? "repeat(3,minmax(0,1fr))"
                      : "repeat(2,minmax(0,1fr))",
                  gap: 10,
                }}
              >
                {NAV_ITEMS.filter(
                  (n: NavItem) =>
                    ![
                      "Overview",
                      "My Loans",
                      "Messaging",
                      "Anika Optimiser",
                    ].includes(n.k),
                ).map((item) => {
                  const isAct = active === item.k;
                  return (
                    <GlassCard
                      key={item.k}
                      as="button"
                      variant="tile"
                      onClick={() => navigate(item.k)}
                      className="mobile-more-tile"
                      style={{
                        minWidth: 0,
                        minHeight: 98,
                        cursor: "pointer",
                        textAlign: "left",
                        transition: "all .15s",
                        border: "none",
                      }}
                      contentStyle={{
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        justifyContent: "flex-start",
                        gap: 10,
                      }}
                    >
                      <GlassIcon>
                        <i
                          className={`ti ${item.i}`}
                          style={{
                            fontSize: 20,
                            color: isAct ? drawerActiveColor : drawerIconColor,
                          }}
                        />
                      </GlassIcon>

                      <div
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: isAct ? drawerActiveColor : drawerTextColor,
                          }}
                        >
                          {item.k}
                        </div>

                        {item.badge && (
                          <span
                            style={{
                              border: "1px solid rgba(255,120,120,.28)",
                              color: "#D13A3A",
                              padding: "2px 6px",
                              borderRadius: 999,
                              fontSize: 9,
                              fontWeight: 800,
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                    </GlassCard>
                  );
                })}
              </div>
            </GlassDrawer>
        )}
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
      {showNewApplication && <NewApplicationModal onClose={() => setShowNewApplication(false)} />}
    </>
  );
}

// ─── Responsive dashboard selector ───────────────────────────────────────────

export default MobileDashboard;
