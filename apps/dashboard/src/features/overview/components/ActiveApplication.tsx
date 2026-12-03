import { SL } from "@/shared/ui/SL";
import { fmt } from "@/shared/lib/format";
import { useMemo } from "react";
import { buildSchedule } from "@/shared/lib/finance";
import { LoginMethod } from "@/auth/types";
import { useViewport } from "@/shared/hooks/useViewport";
import { MY_LOAN_IMG } from "@/features/loans/MyLoansPage";
import { useMember } from "@/shared/member/MemberContext";

interface ActiveApplicationProps {
  loginMethod: LoginMethod;
  sessionTime: string;
}

export function ActiveApplication({
  loginMethod,
  sessionTime,
}: ActiveApplicationProps) {
  const { isMobile } = useViewport();
  const { member } = useMember();
  const app = member?.application ?? null;
  const sch = useMemo(() => buildSchedule(52000, 7.49, 60), []);
  const pmt = sch[0].pmt;
  const bal = sch[11].bal;

  // A signed-in member sees the application they made in the journey; the sample shows a settled loan.
  const card = member
    ? {
        status: app ? (app.submitted ? "Submitted" : "In progress") : "Not started",
        eyebrow: app ? `${app.productLabel.toUpperCase()} · ${app.applicationId}` : "NO APPLICATION YET",
        title: app ? (app.kind === "vehicle" && app.vehicle ? app.asset : app.kind === "vehicle" ? `${app.productLabel} application` : app.kind === "business" ? `${app.productLabel} application` : `${app.productLabel} · ${app.purpose}`) : "Start an application",
        facts: app
          ? [app.lender?.name ?? "Matching lenders", app.lender?.rate ? `${app.lender.rate.toFixed(2)}% p.a. est.` : "Rate to be confirmed", `${app.termMonths} months`]
          : ["Answer a few questions to see your lender matches"],
        image: app?.kind === "vehicle" || app?.kind === "business",
      }
    : { status: "Settled", eyebrow: "VEHICLE LOAN · APP-2024-0847", title: "Toyota Hilux SR5 2024", facts: ["Pepper Money", "7.49% p.a.", "60 months"], image: true };

  const metrics = member
    ? [
        { label: "EST. MONTHLY", value: app?.lender?.monthly ? fmt(app.lender.monthly) : "—", sub: app?.lender ? "estimate" : undefined },
        { label: "AMOUNT", value: app ? fmt(app.amount) : "—" },
        { label: "TERM", value: app ? `${app.termMonths} months` : "—" },
      ]
    : [
        { label: "MONTHLY P&I", value: fmt(pmt) },
        { label: "BALANCE", value: fmt(bal) },
        { label: "REMAINING", value: "48 months", sub: "of 60" },
      ];

  const sessionItems = [
    {
      icon: "ti-shield-check",
      label: `${loginMethod || "Email OTP"}`,
      sub: "Sign-in method",
      v: "pg",
    },
    {
      icon: "ti-lock",
      label: "TLS 1.3",
      sub: "Encrypted connection",
      v: "pg",
    },
    {
      icon: "ti-device-laptop",
      label: "Chrome / macOS",
      sub: "Device",
      v: "pp",
    },
    {
      icon: "ti-clock",
      label: sessionTime,
      sub: "Session started",
      v: "pp",
    },
  ];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "2.6fr 1fr",
        gap: 12,
        alignItems: "stretch",
        marginBottom: 10,
      }}
    >
      <div
        style={{
          padding: isMobile ? 8 : 12,
          borderRadius: 30,
          background:
            "linear-gradient(135deg, rgba(255,255,255,.12), rgba(255,255,255,.03))",
          border: "1px solid rgba(255,255,255,.22)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,.22), 0 24px 60px rgba(69,31,116,.08)",
          backdropFilter: "blur(30px) saturate(160%)",
          WebkitBackdropFilter: "blur(30px) saturate(160%)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) 150px",
            gap: isMobile ? 18 : 12,
            alignItems: "stretch",
          }}
        >
          <div
            data-nav-tone="dark"
            style={{
              position: "relative",
              minHeight: isMobile ? 280 : 220,
              padding: isMobile ? 14 : 20,
              borderRadius: 26,
              overflow: "hidden",
              color: "#fff",
              backgroundImage: `
                linear-gradient(180deg, rgba(255,255,255,.02), rgba(20,0,38,.22)),
                linear-gradient(90deg, rgba(35,0,58,.22), rgba(35,0,58,.02)),
                ${card.image ? `url(${MY_LOAN_IMG})` : "linear-gradient(135deg,#2B0B5A 0%,#4C1D95 48%,#7C3AED 100%)"}
              `,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "saturate(1.16) contrast(1.04)",
              boxShadow:
                "inset 0 1px 0 rgba(255,255,255,.24), inset 0 -80px 120px rgba(18,0,32,.42)",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: isMobile ? 14 : 18,
                right: isMobile ? 18 : 24,
                zIndex: 3,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: "rgba(110,231,183,.88)",
                  boxShadow: "0 0 6px rgba(110,231,183,.22)",
                  flexShrink: 0,
                }}
              />

              <span
                style={{
                  fontSize: isMobile ? 12 : 13,
                  fontWeight: 650,
                  color: "rgba(255,255,255,.92)",
                  letterSpacing: "-0.01em",
                  textShadow: "0 1px 8px rgba(0,0,0,.22)",
                  whiteSpace: "nowrap",
                }}
              >
                {card.status}
              </span>
            </div>
            <div
              style={{
                position: "relative",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: isMobile ? 7 : 9,
                  height: isMobile ? 32 : 34,
                  padding: isMobile ? "0 10px" : "0 14px",
                  borderRadius: 999,
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,.12), rgba(255,255,255,.035))",
                  border: "1px solid rgba(255,255,255,.26)",
                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,.30), inset 0 -1px 0 rgba(255,255,255,.08), 0 10px 24px rgba(20,0,38,.18)",
                  backdropFilter: "blur(24px) saturate(170%)",
                  WebkitBackdropFilter: "blur(24px) saturate(170%)",
                }}
              >
                <span
                  style={{
                    width: isMobile ? 23 : 26,
                    height: isMobile ? 23 : 26,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,.14)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,.18)",
                    flexShrink: 0,
                  }}
                >
                  <i
                    className="ti ti-clipboard-check"
                    style={{
                      fontSize: isMobile ? 12 : 14,
                      color: "rgba(255,255,255,.92)",
                    }}
                  />
                </span>

                <span
                  style={{
                    fontSize: isMobile ? 9 : 11,
                    fontWeight: 800,
                    letterSpacing: ".105em",
                    color: "rgba(255,255,255,.92)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {member ? "YOUR APPLICATION" : "ACTIVE LOAN"}
                </span>
              </div>
            </div>

            <div
              style={{
                position: "absolute",
                left: isMobile ? 18 : 34,
                right: isMobile ? 18 : 34,
                bottom: isMobile ? 24 : 30,
              }}
            >
              <div
                style={{
                  fontSize: isMobile ? 10 : 10,
                  fontWeight: 700,
                  color: "rgba(255,255,255,.62)",
                  marginBottom: 14,
                  letterSpacing: ".11em",
                }}
              >
                {card.eyebrow}
              </div>

              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: isMobile ? 34 : 25,
                  fontWeight: 800,
                  lineHeight: 1.04,
                  color: "#fff",
                  marginBottom: isMobile ? 22 : 14,
                  textShadow: "0 10px 28px rgba(0,0,0,.36)",
                }}
              >
                {isMobile && !member ? (
                  <>
                    Toyota Hilux
                    <br />
                    SR5 · 2024
                  </>
                ) : (
                  card.title
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  gap: isMobile ? 10 : 14,
                  flexWrap: "wrap",
                  alignItems: "center",
                  fontSize: isMobile ? 13 : 14,
                  fontWeight: 750,
                  color: "rgba(255,255,255,.88)",
                }}
              >
                {card.facts.map((fact, index) => (
                  <span key={fact} style={{ display: "contents" }}>
                    {index > 0 && <span style={{ opacity: 0.45 }}>|</span>}
                    <span>{fact}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: isMobile ? "row" : "column",
              width: "100%",
              gap: isMobile ? 6 : 10,
            }}
          >
            {metrics.map((m) => (
              <div
                key={m.label}
                style={{
                  flex: "1 1 0",
                  minWidth: 0,
                  borderRadius: isMobile ? 18 : 22,
                  padding: isMobile ? "13px 2px" : "12px 10px",
                  textAlign: "center",
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,.10), rgba(255,255,255,.03))",
                  border: "1px solid rgba(255,255,255,.16)",
                  boxShadow: `
                    inset 0 1px 0 rgba(255,255,255,.22),
                    0 20px 40px rgba(84,55,130,.08),
                    0 6px 14px rgba(84,55,130,.05)
                  `,
                  backdropFilter: "blur(34px) saturate(190%)",
                  WebkitBackdropFilter: "blur(34px) saturate(190%)",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    left: "15%",
                    width: "70%",
                    height: 1,
                    background:
                      "linear-gradient(90deg, transparent, rgba(255,255,255,.8), transparent)",
                  }}
                />
                <div
                  style={{
                    fontSize: isMobile ? 7 : 9,
                    fontWeight: 800,
                    color: "rgba(124,99,170,.72)",
                    letterSpacing: isMobile ? ".01em" : ".09em",
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.label}
                </div>

                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: isMobile ? 13 : 17,
                    fontWeight: 800,
                    color: "#1B0638",
                    marginTop: 9,
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.value}
                </div>

                {m.sub && (
                  <div
                    style={{
                      fontSize: isMobile ? 9 : 13,
                      fontWeight: 800,
                      color: "rgba(74,45,120,.58)",
                      marginTop: 5,
                    }}
                  >
                    {m.sub}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            marginTop: isMobile ? 18 : 14,
            padding: isMobile ? "0 10px 12px" : "0 18px 14px",
          }}
        >
          <div
            style={{
              position: "relative",
              height: isMobile ? 10 : 11,
              borderRadius: 999,
              padding: 2,
              background:
                "linear-gradient(180deg, rgba(255,255,255,.16), rgba(255,255,255,.045))",
              border: "1px solid rgba(255,255,255,.14)",
              boxShadow:
                "inset 0 1px 0 rgba(255,255,255,.24), inset 0 -1px 0 rgba(255,255,255,.06), 0 14px 34px rgba(84,55,130,.08)",
              backdropFilter: "blur(30px) saturate(180%)",
              WebkitBackdropFilter: "blur(30px) saturate(180%)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 1,
                borderRadius: 999,
                background:
                  "linear-gradient(90deg, rgba(124,58,237,.14), rgba(167,139,250,.08))",
                opacity: 0.75,
              }}
            />

            <div
              style={{
                position: "relative",
                zIndex: 1,
                height: "100%",
                width: "20%",
                borderRadius: 999,
                background:
                  "linear-gradient(90deg, rgba(109,40,217,.95), rgba(167,139,250,.9))",
                boxShadow:
                  "0 0 14px rgba(124,58,237,.38), inset 0 1px 0 rgba(255,255,255,.32)",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              marginTop: 12,
              paddingLeft: 2,
              fontSize: isMobile ? 12 : 14,
              color: "rgba(96,72,143,.72)",
              fontWeight: 750,
            }}
          >
            <span>12 of 60 payments complete · Matures Feb 2029</span>
          </div>
        </div>
      </div>

      <div style={{ alignSelf: "stretch", display: "flex" }}>
        <div
          style={{
            flex: 1,
            borderRadius: 30,
            padding: isMobile ? 16 : 20,
            background:
              "linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.055))",
            border: "1px solid rgba(255,255,255,.26)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,.32), inset 0 -1px 0 rgba(255,255,255,.08), 0 24px 60px rgba(69,31,116,.10)",
            backdropFilter: "blur(36px) saturate(185%)",
            WebkitBackdropFilter: "blur(36px) saturate(185%)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <SL>This session</SL>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              flex: 1,
            }}
          >
            {sessionItems.map((b) => (
              <div
                key={b.label}
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: isMobile ? "12px 14px" : "10px 12px",
                  borderRadius: 18,
                  background:
                    "linear-gradient(135deg, rgba(255,255,255,.14), rgba(255,255,255,.04))",

                  border: "1px solid rgba(255,255,255,.18)",

                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,.22), 0 12px 28px rgba(69,31,116,.05)",

                  backdropFilter: "blur(24px) saturate(170%)",
                  WebkitBackdropFilter: "blur(24px) saturate(170%)",
                }}
              >
                <i
                  className={`ti ${b.icon}`}
                  style={{
                    fontSize: 15,
                    color:
                      b.v === "pg"
                        ? "rgba(16,185,129,.88)"
                        : "rgba(109,40,217,.82)",
                  }}
                />
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#2A124D",
                    }}
                  >
                    {b.label}
                  </div>

                  <div
                    style={{
                      fontSize: 9,
                      color: "rgba(96,72,143,.62)",
                    }}
                  >
                    {b.sub}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
