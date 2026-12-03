import { useViewport } from "@/shared/hooks/useViewport";
import { CreditGaugeRing } from "@/features/overview/components/CreditGaugeRing";
import { useMember, useMemberIdentity } from "@/shared/member/MemberContext";

interface ScoreTile { label: string; score: number; max: number; grade: string; col: string; delta: string; pending?: boolean }

export function CreditProfileCharts() {
  const { isMobile } = useViewport();
  const { member } = useMember();
  const identity = useMemberIdentity();
  const equifax = member?.credit.equifax ?? null;
  const grade = (score: number) => (score >= 800 ? "Excellent" : score >= 700 ? "Strong" : score >= 600 ? "Good" : score >= 500 ? "Fair" : "Low");
  // A member sees only scores that exist for them: the Equifax score from their credit check, the rest after assessment.
  const MEMBER_SCORES: ScoreTile[] = [
    equifax ? { label: "Equifax", score: equifax, max: 1200, grade: grade(equifax), col: "#7C3AED", delta: "From your application" } : { label: "Equifax", score: 0, max: 1200, grade: "Pending", col: "#7C3AED", delta: "After your credit check", pending: true },
    { label: "Illion", score: 0, max: 1000, grade: "Pending", col: "#7C3AED", delta: "After your credit check", pending: true },
    { label: "Anika AI", score: 0, max: 1000, grade: "Pending", col: "#047857", delta: "After assessment", pending: true },
    { label: "Risk grade", score: 0, max: 100, grade: "Pending", col: "#2563EB", delta: "After assessment", pending: true },
  ];
  const SAMPLE_SCORES: ScoreTile[] = [
    {
      label: "Equifax",
      score: 785,
      max: 1200,
      grade: "Strong",
      col: "#7C3AED",
      delta: "+12",
    },
    {
      label: "Illion",
      score: 742,
      max: 1000,
      grade: "Good",
      col: "#7C3AED",
      delta: "+8",
    },
    {
      label: "Anika AI",
      score: 812,
      max: 1000,
      grade: "Excellent",
      col: "#047857",
      delta: "+15",
    },
    {
      label: "Risk grade",
      score: 82,
      max: 100,
      grade: "Low risk",
      col: "#2563EB",
      delta: "↓",
    },
  ];
  const SCORES = member ? MEMBER_SCORES : SAMPLE_SCORES;

  return (
    <div
      style={{
        background: `
                    radial-gradient(circle at 82% 18%, rgba(124,58,237,.32), transparent 34%),
                    radial-gradient(circle at 18% 92%, rgba(91,33,182,.24), transparent 42%),
                    linear-gradient(135deg,#160033 0%,#250064 44%,#4c1d95 76%,#6d28d9 100%)
                `,
        borderRadius: isMobile ? 18 : 20,
        padding: isMobile ? "16px 18px" : "18px 22px",
        marginBottom: 14,
        position: "relative",
        overflow: "hidden",
        boxShadow: "0 8px 32px rgba(91,33,182,.3)",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: -50,
          right: -50,
          width: 220,
          height: 220,
          borderRadius: "50%",
          background:
            "radial-gradient(circle,rgba(167,139,250,.2),transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -40,
          left: 0,
          width: 180,
          height: 180,
          borderRadius: "50%",
          background:
            "radial-gradient(circle,rgba(91,33,182,.25),transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div style={{ position: "relative" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              border: "1px solid rgba(126,231,199,.10)",
              boxShadow: "0 0 4px rgba(126,231,199,.04)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: "#7EE7C7",
              }}
            />
          </div>

          {isMobile ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "rgba(255,255,255,.92)",
                  lineHeight: 1.1,
                }}
              >
                Credit profile
              </div>

              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "rgba(255,255,255,.84)",
                  lineHeight: 1.1,
                }}
              >
                {identity.fullName} · {identity.memberId}
              </div>
            </div>
          ) : (
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: "rgba(255,255,255,.92)",
                lineHeight: 1.1,
              }}
            >
              Credit profile · {identity.fullName} · {identity.memberId}
            </div>
          )}
          <div
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              whiteSpace: "nowrap",
              flexShrink: 0,
              marginLeft: "auto",
              borderRadius: 999,
              background:
                "linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.015))",
              backdropFilter: "blur(18px) saturate(130%)",
              WebkitBackdropFilter: "blur(18px) saturate(130%)",
              border: "1px solid rgba(255,255,255,.0)",
              boxShadow: `
                                  inset 0 1px 0 rgba(255,255,255,.10),
                                  0 2px 10px rgba(0,0,0,.08)
                                `,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                marginLeft: "auto",
                height: 24,
                padding: "0 10px",
                background:
                  "linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.01))",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
                border: "1px solid rgba(255,255,255,.10)",
                borderRadius: 999,
                boxShadow: `
                                      inset 0 1px 0 rgba(255,255,255,.12),
                                      0 2px 8px rgba(0,0,0,.08)
                                    `,
              }}
            >
              <i
                className="ti ti-refresh"
                style={{
                  fontSize: 11,
                  color: "rgba(147,197,253,.82)",
                  filter: "drop-shadow(0 0 4px rgba(147,197,253,.18))",
                  transition: "all .22s ease",
                }}
              />

              <span
                style={{
                  color: "rgba(255,255,255,.88)",
                  fontSize: 9,
                  fontWeight: 600,
                }}
              >
                Updated today
              </span>
            </div>
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)",
            gap: isMobile ? 8 : 14,
            marginBottom: isMobile ? 12 : 18,
          }}
        >
          {SCORES.map((s) => {
            const deltaIcon =
              s.delta === "↓" ? "ti-trending-down" : "ti-trending-up";

            return (
              <div
                key={s.label}
                style={{
                  background: `
                      linear-gradient(145deg,
                          rgba(255,255,255,.13) 0%,
                          rgba(255,255,255,.055) 46%,
                          rgba(255,255,255,.035) 100%
                      )
                  `,
                  backdropFilter: "blur(26px) saturate(145%)",
                  WebkitBackdropFilter: "blur(26px) saturate(145%)",
                  padding: isMobile ? "10px 8px" : "8px 10px",
                  borderRadius: isMobile ? 16 : 18,
                  border: "1px solid rgba(255,255,255,.10)",
                  boxShadow: `
                                            inset 0 1px 0 rgba(255,255,255,.14),
                                            inset 0 -1px 0 rgba(255,255,255,.04),
                                            0 12px 30px rgba(12,0,40,.16)
                                        `,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  transition: "transform .2s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)";
                }}
                onMouseLeave={(e) =>
                  (e.currentTarget.style.transform = "scale(1)")
                }
              >
                <div
                  style={{
                    position: "relative",
                    width: isMobile ? 78 : 84,
                    height: isMobile ? 78 : 84,
                    marginBottom: 2,
                  }}
                >
                  <CreditGaugeRing score={s.score} />

                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <div
                      style={{
                        fontFamily: "'Sora',sans-serif",
                        fontSize: isMobile ? 18 : 18,
                        fontWeight: 800,
                        color: "#fff",
                        lineHeight: 1,
                        textShadow: "0 2px 8px rgba(0,0,0,.18)",
                      }}
                    >
                      {s.pending ? "—" : s.score}
                    </div>
                    <div
                      style={{
                        fontSize: 8,
                        fontWeight: 600,
                        color: "rgba(235,229,255,.78)",
                        marginTop: 7,
                      }}
                    >
                      {s.grade}
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    fontSize: isMobile ? 9 : 11,
                    fontWeight: 600,
                    color: "rgba(255,255,255,.82)",
                    marginTop: 4,
                  }}
                >
                  {s.label}
                </div>
                <div
                  style={{
                    fontSize: isMobile ? 8 : 9,
                    color: "rgba(126,231,199,.86)",
                    marginTop: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  <i className={`ti ${s.pending ? "ti-clock" : deltaIcon}`} style={{ fontSize: 9 }} />
                  {member ? s.delta : `${s.delta} this month`}
                </div>
              </div>
            );
          })}
        </div>
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            justifyContent: "flex-start",
          }}
        >
          {(member
            ? [
                { icon: "ti-file-check", label: equifax ? "Equifax score from your application" : "Credit check not run yet", type: "secondary" },
                { icon: "ti-clock", label: "Other scores after assessment", type: "secondary" },
              ]
            : [
                {
                  icon: "ti-trending-up",
                  label: "All scores improved this month",
                  type: "positive",
                },
                {
                  icon: "ti-shield-check",
                  label: "No adverse listings",
                  type: "positive",
                },
                {
                  icon: "ti-clock",
                  label: "Last updated 8:12am",
                  type: "secondary",
                },
              ]
          ).map((b) => {
            const positive = b.type === "positive";

            return (
              <div
                key={b.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,

                  background:
                    "linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.01))",

                  backdropFilter: "blur(18px) saturate(130%)",
                  WebkitBackdropFilter: "blur(18px) saturate(130%)",

                  border: "1px solid rgba(255,255,255,.08)",
                  borderRadius: 999,

                  padding: "4px 11px",

                  boxShadow: `
                                          inset 0 1px 0 rgba(255,255,255,.08),
                                          0 10px 24px rgba(12,0,40,.14)
                                        `,

                  transition: "all .22s cubic-bezier(.4,0,.2,1)",
                  cursor: positive ? "pointer" : "default",
                }}
                onMouseEnter={(e) => {
                  if (!positive) return;

                  e.currentTarget.style.transform = "translateY(-1px)";
                  e.currentTarget.style.borderColor = "rgba(126,231,199,.18)";
                  e.currentTarget.style.boxShadow = `
                                        inset 0 1px 0 rgba(255,255,255,.14),
                                        0 6px 16px rgba(0,0,0,.12)
                                      `;
                }}
                onMouseLeave={(e) => {
                  if (!positive) return;

                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.borderColor = "rgba(255,255,255,.10)";
                  e.currentTarget.style.boxShadow = `
                                        inset 0 1px 0 rgba(255,255,255,.10),
                                        0 2px 8px rgba(0,0,0,.08)
                                      `;
                }}
              >
                <i
                  className={`ti ${b.icon}`}
                  style={{
                    fontSize: 9,
                    color: positive
                      ? "rgba(126,231,199,.88)"
                      : "rgba(196,181,253,.70)",
                    filter: positive
                      ? "drop-shadow(0 0 4px rgba(126,231,199,.20))"
                      : "none",
                    transition: "all .22s ease",
                  }}
                />
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: positive ? 500 : 450,

                    color: positive
                      ? "rgba(255,255,255,.82)"
                      : "rgba(255,255,255,.58)",

                    transition: "all .22s ease",
                  }}
                >
                  {b.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
