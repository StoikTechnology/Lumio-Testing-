import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { buildSchedule, calcPMT } from "@/shared/lib/finance";
import { useViewport } from "@/shared/hooks/useViewport";
import { IBox } from "@/shared/ui/IBox";
import { Met } from "@/shared/ui/Met";
import { SL } from "@/shared/ui/SL";
import { Card } from "@/shared/ui/Card";
import { Row } from "@/shared/ui/Row";
import { fmt } from "@/shared/lib/format";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { Pill } from "@/shared/ui/Pill";
import { Loan } from "@/features/loans/types";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassCard } from "@/shared/ui/glass";
import PayoutQuoteModal from "@/features/repayments/modals/PayoutQuoteModal";
import LoanContractModal from "@/features/repayments/modals/LoanContractModal";
import { Mail, MapPin, Phone, RefreshCw, ShieldCheck } from "lucide-react";

interface LoanDetailModalProps {
  loan: Loan | null;
  onClose: () => void;
}

export default function LoanDetailModal({
  loan,
  onClose,
}: LoanDetailModalProps) {
  if (!loan) return null;
  const { isMobile } = useViewport();
  const isActive = loan.status === "Approved";
  const sch = isActive
    ? buildSchedule(loan.amount, loan.rate, loan.term)
    : null;
  const pmt = sch ? sch[0].pmt : calcPMT(loan.amount, loan.rate, loan.term);
  const [showSched, setShowSched] = useState(false);
  const [showPayout, setShowPayout] = useState(false);
  const [showContract, setShowContract] = useState(false);
  const [showRefinance, setShowRefinance] = useState(false);
  const [refinanceRequested, setRefinanceRequested] = useState(false);
  let cumInt = 0;
  return (
    <ModalShell
      onClose={onClose}
      zIndex={200}
      style={{
        maxWidth: 720,
        width: "100%",
        padding: 24,
        maxHeight: "90dvh",
        overflowY: "auto",
      }}
    >
      {showPayout && <PayoutQuoteModal onClose={() => setShowPayout(false)} />}
      {showContract && <LoanContractModal loan={loan} onClose={() => setShowContract(false)} />}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 16,
        }}
      >
        <div style={{ display: "flex", gap: 11, alignItems: "flex-start" }}>
          <IBox
            icon={loan.icon || "ti-wallet"}
            color={loan.ic || C.rp}
            bg={loan.bg || C.lvL}
            sz={42}
          />
          <div>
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
                  {loan.type.toUpperCase()}
                </div>

                <div
                  style={{
                    fontSize: 9,
                    color: C.t4,
                    fontWeight: 600,
                    lineHeight: 1.2,
                    marginBottom: 2,
                  }}
                >
                  {loan.id}
                </div>
              </>
            ) : (
              <div
                style={{
                  fontSize: 9,
                  color: C.rp,
                  fontWeight: 700,
                  letterSpacing: ".05em",
                  marginBottom: 2,
                }}
              >
                {loan.type.toUpperCase()} · {loan.id}
              </div>
            )}

            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: isMobile ? 14 : 15,
                fontWeight: 700,
                color: C.t1,
                lineHeight: 1.3,
              }}
            >
              {loan.desc || loan.name}
            </div>

            <div
              style={{
                fontSize: 10,
                color: C.t3,
                marginTop: 2,
                lineHeight: 1.35,
              }}
            >
              {loan.lender} · {fmt(loan.amount)} · {loan.term} months
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <Pill
            label={loan.status ?? "Active"}
            v={
              loan.status === "Approved" || loan.status === "Settled"
                ? "pg"
                : loan.status === "Declined"
                  ? "pr"
                  : "pa"
            }
          />
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)",
          gap: 8,
          marginBottom: 14,
        }}
      >
        <Met
          label="Loan amount"
          value={fmt(loan.amount)}
          sub="Total borrowed"
        />
        <Met label="Interest rate" value={`${loan.rate}%`} sub="p.a." />
        <Met label="Term" value={`${loan.term} mo`} sub="Duration" />
        <Met label="Monthly P&I" value={fmt(pmt)} sub="Repayment" v="ac" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.05fr .95fr", gap: 12, marginBottom: 12 }}>
        <Card gradient style={{ margin: 0 }}>
          <SL>Application timeline & outcome</SL>
          <Row label="Application ID" value={loan.id} icon="ti-hash" />
          <Row label="Lender" value={loan.lender} icon="ti-building-bank" />
          <Row label="Application date" value={loan.applicationDate ?? "Not available"} icon="ti-calendar" />
          <Row label="Approval date" value={loan.approvalDate ?? "Not approved"} icon="ti-circle-check" />
          <Row label="Settlement date" value={loan.settlementDate ?? "Not settled"} icon="ti-calendar-event" />
          <Row label="Loan status" value={loan.status ?? "In progress"} icon="ti-progress" vc={loan.status === "Declined" ? C.dan : C.suc} />
          {loan.status === "Declined" && <Row label="Decision reason" value="Serviceability review" icon="ti-info-circle" vc={C.dan} />}
        </Card>
        <Card style={{ margin: 0 }}>
          <SL>Dealership & Lumio support</SL>
          {loan.dealership ? <>
            <Row label="Dealership" value={loan.dealership} icon="ti-building-store" />
            <div style={{ display: "flex", alignItems: "flex-start", gap: 7, margin: "3px 0 12px 38px", color: C.t3, fontSize: 10, lineHeight: 1.45 }}><MapPin size={13} color={C.rp} />{loan.dealershipAddress}</div>
          </> : <Row label="Dealership" value="Not applicable" icon="ti-building-store" />}
          <Row label="Credit analyst" value={loan.analyst ?? "Lumio Credit Team"} icon="ti-user-shield" />
          <div style={{ display: "flex", flexDirection: "column", gap: 7, margin: "6px 0 0 38px" }}>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 10, color: C.t3 }}><ShieldCheck size={13} color={C.rp} />{loan.analystRole ?? "Credit Analyst"}</span>
            {loan.analystEmail && <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 10, color: C.t3 }}><Mail size={13} color={C.rp} />{loan.analystEmail}</span>}
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 10, color: C.t3 }}><Phone size={13} color={C.rp} />Lumio customer support</span>
          </div>
        </Card>
      </div>

      <Card style={{ marginBottom: 12 }}>
        <SL>Serviceability snapshot at assessment</SL>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: 8 }}>
          {[
            ["Net monthly income", loan.monthlyIncome],
            ["Monthly living costs", loan.monthlyExpenses],
            ["Debt commitments", loan.monthlyCommitments],
            ["Monthly surplus", loan.monthlySurplus],
          ].map(([label, value], idx) => (
            <div key={String(label)} style={{ padding: "10px 11px", borderRadius: 12, background: idx === 3 ? C.sucBg : "#F8FAFC", border: `1px solid ${idx === 3 ? C.sucB : C.border}`, minWidth: 0 }}>
              <div style={{ fontSize: 9, color: C.t3, lineHeight: 1.35, minHeight: 24 }}>{label}</div>
              <div style={{ fontFamily: "'Sora',sans-serif", fontSize: isMobile ? 12 : 14, fontWeight: 800, color: idx === 3 ? C.suc : C.t1, marginTop: 3 }}>{typeof value === "number" ? fmt(value) : "Not available"}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 9, fontSize: 9, lineHeight: 1.45, color: C.t4 }}>Assessment figures shown are a sample snapshot from the application record.</div>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SL>Application documents</SL>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
            <IBox icon="ti-file-certificate" color={loan.contractStatus === "Signed" ? C.suc : C.t4} bg={loan.contractStatus === "Signed" ? C.sucBg : "#F1F5F9"} sz={34} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>Signed loan contract</div>
              <div style={{ fontSize: 9, color: C.t3, marginTop: 2 }}>{loan.contractStatus === "Signed" ? `Executed ${loan.settlementDate ?? "on file"} · ${loan.lender}` : "No contract issued for this application"}</div>
            </div>
          </div>
          <OutlineButton disabled={loan.contractStatus !== "Signed"} onClick={() => setShowContract(true)} style={{ padding: "6px 9px", fontSize: 9, flexShrink: 0 }}><i className="ti ti-eye" /> View signed version</OutlineButton>
        </div>
      </Card>
      {isActive && sch && (
        <>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
              gap: 10,
            }}
          >
            <SL style={{ margin: 0 }}>Repayment schedule</SL>

            <OutlineButton
              style={{ fontSize: 10, padding: "5px 10px" }}
              onClick={() => setShowSched(!showSched)}
            >
              <i className="ti ti-list" style={{ fontSize: 11 }} />
              {showSched ? "Show less" : "Show all 60"}
            </OutlineButton>
          </div>

          <GlassCard
            variant="tile"
            style={{
              padding: 0,
              borderRadius: 12,
              marginBottom: 14,
              overflow: "hidden",
            }}
          >
            <div style={{ overflowX: "auto" }}>
              <div style={{ minWidth: 460 }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "28px 68px 65px 58px 56px 55px",
                    gap: 4,
                    padding: "7px 8px",
                    background: "rgba(255,255,255,.18)",
                    borderBottom: "1px solid rgba(255,255,255,.22)",
                  }}
                >
                  {[
                    "#",
                    "Date",
                    "Payment",
                    "Principal",
                    "Interest",
                    "Balance",
                  ].map((h) => (
                    <div
                      key={h}
                      style={{
                        fontSize: 8,
                        fontWeight: 800,
                        color: C.t4,
                        textTransform: "uppercase",
                        letterSpacing: ".05em",
                      }}
                    >
                      {h}
                    </div>
                  ))}
                </div>

                {(showSched ? sch : sch.slice(0, 8)).map((r) => {
                  cumInt += r.int;

                  return (
                    <div
                      key={r.mo}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "28px 68px 65px 58px 56px 55px",
                        gap: 4,
                        padding: "6px 8px",
                        borderBottom: "1px solid rgba(255,255,255,.16)",
                      }}
                    >
                      <span style={{ fontSize: 10, color: C.t4 }}>{r.mo}</span>

                      <span style={{ fontSize: 10, color: C.t3 }}>
                        {r.date}
                      </span>

                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: C.t1,
                        }}
                      >
                        {fmt(r.pmt)}
                      </span>

                      <span style={{ fontSize: 10, color: C.suc }}>
                        {fmt(r.pri)}
                      </span>

                      <span style={{ fontSize: 10, color: C.dan }}>
                        {fmt(r.int)}
                      </span>

                      <span
                        style={{
                          fontSize: 10,
                          color: C.rp,
                          fontWeight: 600,
                        }}
                      >
                        {fmt(r.bal)}
                      </span>
                    </div>
                  );
                })}

                {!showSched && (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "8px",
                      fontSize: 10,
                      color: C.t4,
                      background: "rgba(255,255,255,.10)",
                    }}
                  >
                    Showing 8 of 60 rows
                  </div>
                )}
              </div>
            </div>
          </GlassCard>
        </>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <OutlineButton
          onClick={onClose}
          style={{ flex: 1, justifyContent: "center" }}
        >
          Close
        </OutlineButton>
        <PrimaryButton
          disabled={!isActive}
          title={isActive ? "Request a formal payout figure from the lender" : "Payout requests are only available for active loans"}
          onClick={() => isActive && setShowPayout(true)}
          style={{ flex: 2, justifyContent: "center", fontSize: 11, opacity: isActive ? 1 : .52, cursor: isActive ? "pointer" : "not-allowed" }}
        >
          <i className="ti ti-calculator" style={{ fontSize: 12 }} /> Request payout figure
        </PrimaryButton>
        <OutlineButton onClick={() => setShowRefinance(true)} style={{ flex: 2, justifyContent: "center", fontSize: 11 }}><RefreshCw size={13} /> Explore refinance</OutlineButton>
      </div>
      {!isActive && <div style={{ marginTop: 7, textAlign: "center", fontSize: 9, color: C.t4 }}>Payout figures are available for active loans only. Refinance requests start a new eligibility review.</div>}
      {showRefinance && (
        <ModalShell onClose={() => setShowRefinance(false)} zIndex={400} style={{ maxWidth: 420, width: "100%", padding: 24 }}>
          {refinanceRequested ? <div style={{ textAlign: "center", padding: 8 }}><IBox icon="ti-circle-check" color={C.suc} bg={C.sucBg} sz={48} /><div style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, color: C.t1, marginTop: 12 }}>Review request noted</div><div style={{ fontSize: 11, color: C.t3, lineHeight: 1.55, margin: "8px 0 16px" }}>A Lumio analyst can review refinance options for {loan.id}. This demo doesn’t submit a live application.</div><PrimaryButton onClick={() => setShowRefinance(false)} style={{ width: "100%", justifyContent: "center" }}>Done</PrimaryButton></div> : <><div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}><IBox icon="ti-refresh" color={C.rp} bg={C.lvL} sz={40} /><div><div style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, color: C.t1 }}>Explore a refinance</div><div style={{ fontSize: 10, color: C.t3, marginTop: 2 }}>{loan.id} · {loan.lender}</div></div></div><div style={{ fontSize: 11, color: C.t3, lineHeight: 1.6, marginBottom: 16 }}>A Lumio analyst can review your current loan, eligibility and available lender options. Your request will start a new assessment and won’t change this loan.</div><div style={{ display: "flex", gap: 8 }}><OutlineButton onClick={() => setShowRefinance(false)} style={{ flex: 1, justifyContent: "center" }}>Cancel</OutlineButton><PrimaryButton onClick={() => setRefinanceRequested(true)} style={{ flex: 1, justifyContent: "center" }}><RefreshCw size={13} /> Request review</PrimaryButton></div></>}
        </ModalShell>
      )}
    </ModalShell>
  );
}
