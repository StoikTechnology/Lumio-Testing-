import { assetUrl } from "@/shared/lib/assetUrl";
import { useViewport } from "@/shared/hooks/useViewport";
import { Met } from "@/shared/ui/Met";
import { fmt } from "@/shared/lib/format";
import { Card } from "@/shared/ui/Card";
import { IBox } from "@/shared/ui/IBox";
import { C } from "@/shared/constants/theme";
import { SL } from "@/shared/ui/SL";
import { useMemo, useState } from "react";
import LoanDetailModal from "@/features/loans/modals/LoanDetailModal";
import { buildSchedule } from "@/shared/lib/finance";
import { AL, LOAN_HIST } from "@/features/loans/constants";
import myloan from "@/assets/img/vehicles/myloan.jpeg";
import { Pill } from "@/shared/ui/Pill";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { Loan } from "@/features/loans/types";
import { ArrowUpRight, CalendarDays, ChevronRight, ClipboardList, Landmark, UserRound, type LucideIcon } from "lucide-react";
import { PageKey } from "@/navigation/pageMap";
import { ApplicationInProgress } from "@/features/loans/application/ApplicationInProgress";
import { useMember } from "@/shared/member/MemberContext";
import { MemberApplication } from "@/features/loans/MemberApplication";

export const MY_LOAN_IMG = assetUrl(myloan);

export default function MyLoansPage({ navigate }: { navigate?: (page: PageKey) => void }) {
  const { isMobile } = useViewport();
  const { member } = useMember();
  const [selected, setSelected] = useState<Loan | null>(null);
  const sch = useMemo(() => buildSchedule(AL.amount, AL.rate, AL.term), []);
  const pmt = sch[0].pmt,
    bal = sch[AL.paidCount - 1].bal,
    totalInt = pmt * AL.term - AL.amount;
  const milestones: { label: string; date: string; Icon: LucideIcon }[] = [
    { label: "Application received", date: AL.applicationDate, Icon: CalendarDays },
    { label: "Approved", date: AL.approvalDate, Icon: ClipboardList },
    { label: "Settled", date: AL.settlementDate, Icon: Landmark },
  ];
  return (
    <div>
      {member ? <MemberApplication member={member} navigate={navigate} /> : <ApplicationInProgress navigate={navigate} />}
      {member ? (
        <section aria-label="Active loans" style={{ padding: 16, border: `1px solid ${C.border}`, borderRadius: 16, background: "#fff" }}>
          <SL>Active loans</SL>
          <p style={{ margin: 0, color: C.t3, fontSize: 12, lineHeight: 1.55 }}>
            You don't have an active Lumio loan yet. Once your loan settles, its balance, repayments and contract appear here.
            {member.liabilities.rows.length > 0 && " Debts you told us about with other lenders are in My Profile and Financial Position."}
          </p>
        </section>
      ) : <>
      {selected && (
        <LoanDetailModal loan={selected} onClose={() => setSelected(null)} />
      )}
      <div
        style={{
          fontSize: isMobile ? 10 : 11,
          color: C.t3,
          marginBottom: 8,
          display: "flex",
          alignItems: isMobile ? "flex-start" : "center",
          gap: 6,
          lineHeight: 1.4,
        }}
      >
        <i
          className="ti ti-info-circle"
          style={{
            fontSize: isMobile ? 13 : 12,
            color: C.lv,
            flexShrink: 0,
            marginTop: isMobile ? 1 : 0,
          }}
        />

        <span>
          Click any loan card to view full application details and repayment
          schedule.
        </span>
      </div>
      <Card
        gradient
        style={{ cursor: "pointer" }}
        onClick={() => setSelected({ ...AL, desc: AL.name })}
      >
        <SL>Active loan · click to view full details</SL>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 12,
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 11,
              flex: 1,
              minWidth: 0,
              alignItems: "flex-start",
            }}
          >
            <div
              style={{
                width: isMobile ? 96 : 120,
                height: isMobile ? 70 : 84,
                borderRadius: 12,
                overflow: "hidden",
                flexShrink: 0,
                background: C.lvL,
                border: `1px solid ${C.lv2}`,
              }}
            >
              <img
                src={MY_LOAN_IMG}
                alt={AL.name}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 2,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  {isMobile ? (
                    <>
                      <div
                        style={{
                          fontSize: 9,
                          color: C.rp,
                          fontWeight: 700,
                          letterSpacing: ".05em",
                          lineHeight: 1.2,
                        }}
                      >
                        VEHICLE LOAN
                      </div>

                      <div
                        style={{
                          fontSize: 9,
                          color: C.t4,
                          fontWeight: 600,
                          lineHeight: 1.2,
                        }}
                      >
                        {AL.id}
                      </div>
                    </>
                  ) : (
                    <div
                      style={{
                        fontSize: 9,
                        color: C.rp,
                        fontWeight: 700,
                        letterSpacing: ".05em",
                        lineHeight: 1.3,
                      }}
                    >
                      VEHICLE LOAN · {AL.id}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    flexShrink: 0,
                    transform: isMobile ? "scale(.9)" : "none",
                    transformOrigin: "top right",
                  }}
                >
                  <Pill label="Approved" v="pg" icon="ti-circle-check" />
                </div>
              </div>

              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: isMobile ? 12 : 14,
                  fontWeight: 700,
                  color: C.t1,
                  lineHeight: 1.35,
                  marginTop: 2,
                  width: "100%",
                }}
              >
                {AL.name}
              </div>

              <div
                style={{
                  fontSize: isMobile ? 9 : 10,
                  color: C.t3,
                  marginTop: 2,
                  lineHeight: 1.35,
                  wordBreak: "keep-all",
                }}
              >
                {AL.lender} · {fmt(AL.amount)} · {AL.term} months · {AL.rate}%
                p.a.
              </div>

              <ProgressBar pct={Math.round((AL.paidCount / AL.term) * 100)} />

              <div style={{ fontSize: 9, color: C.t4, marginTop: 2 }}>
                {AL.paidCount} payments made · {AL.term - AL.paidCount}{" "}
                remaining
              </div>

              {!isMobile && (
                <div
                  style={{
                    fontSize: 9,
                    color: C.lv,
                    fontWeight: 500,
                    marginTop: 3,
                  }}
                >
                  Click to expand ↓
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "repeat(3,minmax(0,1fr))",
            gap: 8,
            padding: "11px 0",
            marginBottom: 10,
            borderTop: `1px solid ${C.border}`,
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          {milestones.map(({ label, date, Icon }) => (
            <div key={label} style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
              <span style={{ width: 28, height: 28, borderRadius: 9, display: "grid", placeItems: "center", background: C.lvL, color: C.rp, flexShrink: 0 }}>
                <Icon size={14} strokeWidth={2} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 9, color: C.t4, fontWeight: 600 }}>{label}</div>
                <div style={{ fontSize: 11, color: C.t1, fontWeight: 700 }}>{date}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", minWidth: 0 }}>
            <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 10, color: C.t3 }}><Landmark size={13} color={C.rp} />{AL.dealership}</span>
            <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 10, color: C.t3 }}><UserRound size={13} color={C.rp} />{AL.analyst} · {AL.analystRole}</span>
          </div>
          <button type="button" onClick={(e) => { e.stopPropagation(); setSelected({ ...AL, desc: AL.name }); }} style={{ border: 0, background: "transparent", display: "inline-flex", alignItems: "center", gap: 4, color: C.rp, fontSize: 10, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
            Details <ArrowUpRight size={13} />
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)",
            gap: 8,
          }}
        >
          <Met label="Monthly P&I" value={fmt(pmt)} sub="P & interest" v="ac" />
          <Met
            label="Outstanding"
            value={fmt(bal)}
            sub={`After ${AL.paidCount} pmts`}
          />
          <Met
            label="Total interest"
            value={fmt(totalInt)}
            sub="Over full term"
            v="r"
          />
          <Met label="Payoff date" value={AL.endDate} sub="Maturity" v="g" />
        </div>
      </Card>
      <Card>
        <SL>Select a loan to view its full details.</SL>
        {LOAN_HIST.map((loan: Loan) => (
          <div
            key={loan.id}
            onClick={() => setSelected(loan)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 0",
              borderBottom: `1px solid ${C.border}`,
              cursor: "pointer",
              borderRadius: 6,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "#F9F7FF")}
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
          >
            <IBox icon={loan.icon} color={loan.ic} bg={loan.bg} sz={34} />
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 9, color: C.t4, flexWrap: "wrap" }}>
                <span>{loan.type}</span><span style={{ color: C.border2 }}>•</span><span>{loan.id}</span>
                <span style={{ color: C.border2 }}>•</span><span>Applied {loan.applicationDate}</span>
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: C.t1,
                  marginTop: 1,
                }}
              >
                {loan.desc}
              </div>
              <div style={{ fontSize: 10, color: C.t3, marginTop: 1 }}>
                {loan.lender} · {fmt(loan.amount)} · {loan.term} mo ·{" "}
                {loan.rate}%
              </div>
              <div style={{ fontSize: 9, color: C.t4, marginTop: 3, display: "flex", alignItems: "center", gap: 4 }}>
                <UserRound size={11} /> Analyst: {loan.analyst}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <Pill
                label={loan.status ?? ""}
                v={loan.status === "Settled" ? "pg" : "pr"}
              />
              <ChevronRight size={15} color={C.t4} />
            </div>
          </div>
        ))}
      </Card>
      </>}
    </div>
  );
}
