import { useMemo, useState } from "react";
import { Card } from "@/shared/ui/Card";
import { C } from "@/shared/constants/theme";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { Met } from "@/shared/ui/Met";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { SL } from "@/shared/ui/SL";
import { useViewport } from "@/shared/hooks/useViewport";
import { buildSchedule } from "@/shared/lib/finance";
import { fmt } from "@/shared/lib/format";
import { Row } from "@/shared/ui/Row";
import { Divider } from "@/shared/ui/Divider";
import { ChartType, ViewMode } from "@/features/repayments/types";
import { AlertBox } from "@/shared/ui/AlertBox";
import { AnikaBar } from "@/shared/ui/AnikaBar";
import PayoutQuoteModal from "@/features/repayments/modals/PayoutQuoteModal";
import LoanContractModal from "@/features/repayments/modals/LoanContractModal";
import DownloadStatementModal from "@/features/repayments/modals/DownloadStatementModal";
import { AL } from "@/features/loans/constants";

interface ChartBtnProps {
  id: ChartType;
  icon: string;
  label: string;
}

interface BarGroup {
  label: string;
  pri: number;
  int: number;
}

const activeFacilities = [
  { id: AL.id, name: AL.name, type: "Vehicle loan", lender: AL.lender, balance: 43090, original: AL.amount, rate: AL.rate, rateLabel: "Fixed p.a.", term: 60, paid: AL.paidCount, debit: 1042, dueDay: AL.debitDay, bank: AL.bank, bsb: AL.bsb, account: AL.acc, start: "2024-03-04", reference: "PP-2024-847291", phone: AL.lenderPhone, icon: "ti-car", accent: C.rp },
  { id: "HOME-CBA-01", name: "Owner-occupied home loan", type: "Home mortgage", lender: "Commonwealth Bank", balance: 610000, original: 690000, rate: 6.24, rateLabel: "Variable · profile estimate", term: 360, paid: 48, debit: 2271, dueDay: 1, bank: "Commonwealth Bank", bsb: "062-198", account: "xxxxx382", start: "2021-06-01", reference: "CBA-HOME-••1842", phone: "13 22 21", icon: "ti-home", accent: C.inf },
  { id: "INV-CBA-02", name: "Investment property loan", type: "Investment mortgage", lender: "Commonwealth Bank", balance: 320000, original: 320000, rate: 6.74, rateLabel: "Interest only · p.a.", term: 360, paid: 18, debit: 1797, dueDay: 15, bank: "Commonwealth Bank", bsb: "062-198", account: "xxxxx382", start: "2024-01-15", reference: "CBA-INV-••7305", phone: "13 22 21", icon: "ti-building-community", accent: C.suc },
  { id: "ANZ-CARD-03", name: "ANZ Platinum credit card", type: "Credit card", lender: "ANZ", balance: 18000, original: 24000, rate: 20.49, rateLabel: "Purchase rate · p.a.", term: 48, paid: 12, debit: 540, dueDay: 22, bank: "ANZ", bsb: "013-445", account: "xxxxx731", start: "2024-06-22", reference: "ANZ-••9081", phone: "13 13 14", icon: "ti-credit-card", accent: C.warn },
];

export default function LoanRepaymentsPage() {
  const { isMobile } = useViewport();
  const [showAll, setShowAll] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState(AL.id);
  const activeLoan = activeFacilities.find((loan) => loan.id === selectedLoanId) ?? activeFacilities[0];
  const [showPayout, setShowPayout] = useState(false);
  const [showContract, setShowContract] = useState(false);
  const [showStmt, setShowStmt] = useState(false);
  const [view, setView] = useState<ViewMode>("chart"); // "chart" | "table"
  const [chartType, setChartType] = useState<ChartType>("area"); // "area" | "bar" | "donut"
  const sch = useMemo(() => {
    const rows = buildSchedule(activeLoan.original, activeLoan.rate, activeLoan.term);
    const start = new Date(`${activeLoan.start}T12:00:00`);
    let modeledBalance = activeLoan.original;
    return rows.map((row, index) => {
      const due = new Date(start.getFullYear(), start.getMonth() + index + 1, activeLoan.dueDay);
      const interest = Math.min(activeLoan.debit, row.int);
      const principal = activeLoan.rateLabel.startsWith("Interest only") ? 0 : Math.max(0, activeLoan.debit - interest);
      modeledBalance = Math.max(0, modeledBalance - principal);
      return { ...row, pmt: activeLoan.debit, int: interest, pri: principal, bal: modeledBalance, date: due.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "2-digit" }) };
    });
  }, [activeLoan]);
  const paid = Math.min(activeLoan.paid, sch.length);
  const bal = activeLoan.balance;
  const pmt = activeLoan.debit;
  const totalInt = sch.reduce((sum, row) => sum + row.int, 0);
  const intPaid = sch.slice(0, paid).reduce((sum, row) => sum + row.int, 0);
  const priPaid = Math.max(0, activeLoan.original - bal);
  const shown = showAll ? sch : sch.slice(0, 12);

  // SVG chart helpers
  const W = 700,
    H = 180,
    PAD = { t: 16, r: 20, b: 36, l: 56 };
  const cW = W - PAD.l - PAD.r,
    cH = H - PAD.t - PAD.b;

  // Area / line chart data (monthly balance over 60 months)
  const balPts = sch.map((r, i) => ({ x: i, y: r.bal }));
  const maxBal = activeLoan.original;
  const bx = (i: number) => PAD.l + i * (cW / (sch.length - 1));
  const by = (v: number) => PAD.t + cH - (v / maxBal) * cH;
  const balPath = balPts
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${bx(p.x).toFixed(1)},${by(p.y).toFixed(1)}`,
    )
    .join(" ");
  const areaPath =
    balPath +
    ` L${bx(sch.length - 1).toFixed(1)},${(PAD.t + cH).toFixed(1)} L${PAD.l},${(PAD.t + cH).toFixed(1)} Z`;

  // Donut data
  const donutR = 64,
    donutCX = 90,
    donutCY = 90;

  // Cumulative offset calc for donut
  const seg1 = (priPaid / activeLoan.original) * 2 * Math.PI * donutR;
  const seg2 = (intPaid / activeLoan.original) * 2 * Math.PI * donutR;
  const seg3 = ((activeLoan.original - priPaid) / activeLoan.original) * 2 * Math.PI * donutR;
  const circ = 2 * Math.PI * donutR;

  // Bar chart showing 12 month periods
  const barGroups = [];
  for (let i = 0; i < sch.length; i += 12) {
    const slice = sch.slice(i, i + 12);
    barGroups.push({
      label: `Yr ${Math.floor(i / 12) + 1}`,
      pri: slice.reduce((s, r) => s + r.pri, 0),
      int: slice.reduce((s, r) => s + r.int, 0),
    });
  }
  const maxBar = Math.max(...barGroups.map((b) => b.pri + b.int));
  const barW2 = (cW / barGroups.length) * 0.6;

  // Tooltip state
  const [hov, setHov] = useState<number | null>(null);

  // X-axis labels (every 12 months)
  const xLabels = Array.from(new Set([0, Math.floor((sch.length - 1) / 3), Math.floor(((sch.length - 1) * 2) / 3), sch.length - 1])).map((i) => ({ i, label: new Date(sch[i].date).toLocaleDateString("en-AU", { month: "short", year: "2-digit" }) }));

  const ChartBtn = ({ id, icon, label }: ChartBtnProps) => (
    <button
      onClick={() => setChartType(id)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "5px 11px",
        borderRadius: 8,
        border: `1.5px solid ${chartType === id ? C.lv2 : C.border2}`,
        background: chartType === id ? C.lvL : "#fff",
        color: chartType === id ? C.rp : C.t3,
        fontSize: 10,
        fontWeight: chartType === id ? 700 : 400,
        cursor: "pointer",
        fontFamily: "inherit",
        transition: "all .15s",
      }}
    >
      <i className={`ti ${icon}`} style={{ fontSize: 12 }} />
      {label}
    </button>
  );

  return (
    <div className="loan-repayments-page">
      <style>{`@media (max-width: 767px) {
        .loan-repayments-page > div[style*="position: fixed"] { position: fixed !important; inset: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; padding: calc(16px + env(safe-area-inset-top)) 14px calc(16px + env(safe-area-inset-bottom)); overflow: hidden !important; }
        .loan-repayments-page > div[style*="position: fixed"] > div { width: 100% !important; max-width: 390px !important; height: auto !important; max-height: calc(100dvh - 148px - env(safe-area-inset-top) - env(safe-area-inset-bottom)) !important; overflow-y: auto !important; -webkit-overflow-scrolling: touch !important; border-radius: 22px !important; padding: 20px 16px !important; box-sizing: border-box !important; margin: 0 auto !important; }
        .loan-repayments-page > div[style*="position: fixed"] [style*="grid-template-columns:1fr 1fr"], .loan-repayments-page > div[style*="position: fixed"] [style*="grid-template-columns: 1fr 1fr"], .loan-repayments-page > div[style*="position: fixed"] [style*="grid-template-columns:repeat(2"], .loan-repayments-page > div[style*="position: fixed"] [style*="grid-template-columns: repeat(2"] { grid-template-columns: 1fr !important; }
        .loan-repayments-page > div[style*="position: fixed"] button { min-height: 42px; }
        .loan-repayments-page > div[style*="position: fixed"] input, .loan-repayments-page > div[style*="position: fixed"] select { max-width: 100% !important; }
      }`}</style>
      {showPayout && <PayoutQuoteModal onClose={() => setShowPayout(false)} />}
      {showContract && (
        <LoanContractModal onClose={() => setShowContract(false)} />
      )}
      {showStmt && (
        <DownloadStatementModal onClose={() => setShowStmt(false)} />
      )}
      <div style={{ marginBottom: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 12, marginBottom: 8, flexWrap: "wrap" }}>
          <div><SL style={{ margin: 0 }}>Your active facilities</SL><div style={{ fontSize: 10, color: C.t3, marginTop: 3 }}>Select a facility to see its balance, lender, next debit and full schedule.</div></div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 9, color: C.t4, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 99, padding: "5px 9px" }}><i className="ti ti-info-circle" aria-hidden="true" />Preview figures · confirm with your lender</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 8 }}>
          {activeFacilities.map((loan) => {
            const isSelected = loan.id === activeLoan.id;
            return <button key={loan.id} type="button" aria-pressed={isSelected} aria-label={`${loan.type}, ${loan.lender}, balance ${fmt(loan.balance)}, repayment ${fmt(loan.debit)} monthly${isSelected ? ", selected" : ""}`} onClick={() => { setSelectedLoanId(loan.id); setShowAll(false); }} style={{ textAlign: "left", padding: isMobile ? "10px" : "12px", borderRadius: 14, border: `1px solid ${isSelected ? loan.accent : C.border}`, background: isSelected ? `${loan.accent}0D` : "#fff", boxShadow: isSelected ? `0 0 0 2px ${loan.accent}20, 0 8px 22px rgba(15,23,42,.07)` : "0 4px 14px rgba(15,23,42,.04)", cursor: "pointer", fontFamily: "inherit", minWidth: 0, transition: "box-shadow .18s ease, border-color .18s ease, transform .18s ease" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 8 }}><span style={{ width: 30, height: 30, borderRadius: 10, background: `${loan.accent}18`, color: loan.accent, display: "grid", placeItems: "center", flexShrink: 0 }}><i className={`ti ${loan.icon}`} aria-hidden="true" style={{ fontSize: 16 }} /></span><span style={{ color: C.t3, fontSize: 8, fontWeight: 700, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{loan.lender}</span></div>
              <div style={{ color: C.t1, fontSize: 11, fontWeight: 750, lineHeight: 1.3, minHeight: 28 }}>{loan.type}</div><div style={{ color: C.t3, fontSize: 9, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{loan.name}</div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline", marginTop: 10, paddingTop: 8, borderTop: `1px solid ${isSelected ? `${loan.accent}25` : C.border}` }}><strong style={{ color: C.t1, fontFamily: "'Sora',sans-serif", fontSize: 14 }}>{fmt(loan.balance)}</strong><span style={{ color: C.t3, fontSize: 9 }}>{fmt(loan.debit)}/mo</span></div>
            </button>;
          })}
        </div>
      </div>
      <AnikaBar msg={`${paid} scheduled payments recorded · ${activeLoan.lender} facility · Next scheduled debit: ${sch[Math.min(paid, sch.length - 1)].date}`} />
      <AlertBox
        v="warn"
        icon="ti-bell-ringing"
        title="Upcoming scheduled repayment"
      >
        <strong>{fmt(activeLoan.debit)}</strong> is scheduled from{" "}
        <strong>{activeLoan.bank}</strong> (BSB {activeLoan.bsb} · account {activeLoan.account}) on{" "}
        <strong>{sch[Math.min(paid, sch.length - 1)].date}</strong> (scheduled monthly on the {activeLoan.dueDay}{activeLoan.dueDay === 1 ? "st" : activeLoan.dueDay === 2 ? "nd" : activeLoan.dueDay === 3 ? "rd" : "th"}).
      </AlertBox>

      {/* Summary metrics */}
      <Card gradient>
        <SL>{activeLoan.name} · loan summary</SL>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <Met
            label="Original loan"
            value={fmt(activeLoan.original)}
            sub={activeLoan.type}
            v="ac"
          />
          <Met
            label="Current balance"
            value={fmt(bal)}
            sub={`${paid} payments recorded`}
          />
          <Met
            label="Principal paid"
            value={fmt(priPaid)}
            sub="Equity built"
            v="g"
          />
          <Met label="Interest paid" value={fmt(intPaid)} sub="To date" v="r" />
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)",
            gap: 8,
          }}
        >
          <Met label="Scheduled repayment" value={fmt(pmt)} sub={activeLoan.type === "Credit card" ? "Monthly minimum" : "Monthly debit"} v="ac" />
          <Met label="Rate" value={`${activeLoan.rate}%`} sub={activeLoan.rateLabel} />
          <Met label="Remaining" value={`${Math.max(0, activeLoan.term - paid)} mo`} sub={`of ${activeLoan.term}`} />
          <Met
            label="Total interest"
            value={fmt(totalInt)}
            sub="Full term"
            v="r"
          />
        </div>
      </Card>

      {/* Chart / Table toggle bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={() => setView("chart")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 14px",
              borderRadius: 9,
              border: `1.5px solid ${view === "chart" ? C.lv2 : C.border2}`,
              background:
                view === "chart"
                  ? "linear-gradient(135deg,#7C3AED,#2563EB)"
                  : "#fff",
              color: view === "chart" ? "#fff" : C.t3,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "inherit",
              transition: "all .2s",
            }}
          >
            <i className="ti ti-chart-line" style={{ fontSize: 13 }} />
            Chart view
          </button>
          <button
            onClick={() => setView("table")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 14px",
              borderRadius: 9,
              border: `1.5px solid ${view === "table" ? C.lv2 : C.border2}`,
              background:
                view === "table"
                  ? "linear-gradient(135deg,#7C3AED,#2563EB)"
                  : "#fff",
              color: view === "table" ? "#fff" : C.t3,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "inherit",
              transition: "all .2s",
            }}
          >
            <i className="ti ti-table" style={{ fontSize: 13 }} />
            Table view
          </button>
        </div>
        {view === "chart" && (
          <div style={{ display: "flex", gap: 5 }}>
            <ChartBtn id="area" icon="ti-chart-area" label="Balance" />
            <ChartBtn id="bar" icon="ti-chart-bar" label="P&I breakdown" />
            <ChartBtn id="donut" icon="ti-chart-donut" label="Split" />
          </div>
        )}
      </div>

      {/* ── CHART VIEW ──────────────────────────────────────────────────── */}
      {view === "chart" && (
        <Card style={{ marginBottom: 10 }}>
          {/* Chart header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              marginBottom: 14,
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.t1,
                  marginBottom: 2,
                }}
              >
                {chartType === "area"
                  ? "Loan balance over time"
                  : chartType === "bar"
                    ? "Principal vs Interest by year"
                    : "Principal · Interest · Balance split"}
              </div>
              <div style={{ fontSize: 10, color: C.t3 }}>
                {chartType === "area"
                  ? `${sch.length} scheduled payments. Select a bar to view details.`
                  : chartType === "bar"
                    ? "Annual payment composition"
                    : "Total loan breakdown as of today"}
              </div>
            </div>
            {chartType !== "donut" && (
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                {chartType === "area" && (
                  <>
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 10,
                        color: C.rp,
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 3,
                          borderRadius: 2,
                          background: C.rp,
                          display: "inline-block",
                        }}
                      />{" "}
                      Balance
                    </span>
                  </>
                )}
                {chartType === "bar" && (
                  <>
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 10,
                        color: C.suc,
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 2,
                          background: C.suc,
                          display: "inline-block",
                        }}
                      />{" "}
                      Principal
                    </span>
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 10,
                        color: C.dan,
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 2,
                          background: C.dan,
                          display: "inline-block",
                        }}
                      />{" "}
                      Interest
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ── AREA CHART ── */}
          {chartType === "area" && (
            <div style={{ overflowX: "auto" }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                style={{ display: "block", maxHeight: 200 }}
              >
                <defs>
                  <linearGradient id="balGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.rp} stopOpacity="0.25" />
                    <stop offset="100%" stopColor={C.rp} stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="paidGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.suc} stopOpacity="0.18" />
                    <stop offset="100%" stopColor={C.suc} stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
                  <g key={pct}>
                    <line
                      x1={PAD.l}
                      y1={PAD.t + cH * pct}
                      x2={PAD.l + cW}
                      y2={PAD.t + cH * pct}
                      stroke={C.border}
                      strokeWidth="1"
                    />
                    <text
                      x={PAD.l - 6}
                      y={PAD.t + cH * pct + 4}
                      textAnchor="end"
                      fontSize="9"
                      fill={C.t4}
                    >
                      {fmt(maxBal * (1 - pct))}
                    </text>
                  </g>
                ))}
                {/* Area fill */}
                <path d={areaPath} fill="url(#balGrad)" />
                {/* Balance line */}
                <path
                  d={balPath}
                  fill="none"
                  stroke={C.rp}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Paid marker */}
                <line
                  x1={bx(paid - 1)}
                  y1={PAD.t}
                  x2={bx(paid - 1)}
                  y2={PAD.t + cH}
                  stroke={C.suc}
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <rect
                  x={bx(paid - 1) - 22}
                  y={PAD.t}
                  width={44}
                  height={16}
                  rx={4}
                  fill={C.sucBg}
                  stroke={C.sucB}
                  strokeWidth="1"
                />
                <text
                  x={bx(paid - 1)}
                  y={PAD.t + 11}
                  textAnchor="middle"
                  fontSize="8"
                  fill={C.suc}
                  fontWeight="700"
                >
                  Today
                </text>
                {/* X axis labels */}
                {xLabels.map((xl) => (
                  <text
                    key={xl.i}
                    x={bx(xl.i)}
                    y={H - 6}
                    textAnchor="middle"
                    fontSize="9"
                    fill={C.t4}
                  >
                    {xl.label}
                  </text>
                ))}
                {/* Hover dots */}
                {sch
                  .filter((_, i) => i % 6 === 0)
                  .map((r, i) => (
                    <circle
                      key={i}
                      cx={bx(r.mo - 1)}
                      cy={by(r.bal)}
                      r={hov === r.mo ? "6" : "3.5"}
                      fill={r.mo - 1 < paid ? C.suc : C.rp}
                      stroke="#fff"
                      strokeWidth="1.5"
                      style={{ cursor: "pointer", transition: "r .15s" }}
                      onMouseEnter={() => setHov(r.mo)}
                      onMouseLeave={() => setHov(null)}
                    />
                  ))}
                {/* Tooltip */}
                {hov &&
                  (() => {
                    const r = sch[hov - 1];
                    const tx = bx(r.mo - 1);
                    const ty = by(r.bal);
                    const flip = tx > W - 120;
                    return (
                      <g>
                        <rect
                          x={flip ? tx - 105 : tx + 8}
                          y={ty - 28}
                          width={96}
                          height={52}
                          rx={6}
                          fill={C.t1}
                          opacity=".92"
                        />
                        <text
                          x={flip ? tx - 57 : tx + 56}
                          y={ty - 13}
                          textAnchor="middle"
                          fontSize="8"
                          fill={C.t4}
                        >
                          Mo {r.mo} · {r.date}
                        </text>
                        <text
                          x={flip ? tx - 57 : tx + 56}
                          y={ty + 2}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#fff"
                          fontWeight="700"
                        >
                          {fmt(r.bal)}
                        </text>
                        <text
                          x={flip ? tx - 57 : tx + 56}
                          y={ty + 16}
                          textAnchor="middle"
                          fontSize="8"
                          fill="#A855F7"
                        >
                          P:{fmt(r.pri)} I:{fmt(r.int)}
                        </text>
                      </g>
                    );
                  })()}
              </svg>
            </div>
          )}

          {/* ── BAR CHART ── */}
          {chartType === "bar" && (
            <div style={{ overflowX: "auto" }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                style={{ display: "block", maxHeight: 200 }}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
                  <g key={pct}>
                    <line
                      x1={PAD.l}
                      y1={PAD.t + cH * pct}
                      x2={PAD.l + cW}
                      y2={PAD.t + cH * pct}
                      stroke={C.border}
                      strokeWidth="1"
                    />
                    <text
                      x={PAD.l - 6}
                      y={PAD.t + cH * pct + 4}
                      textAnchor="end"
                      fontSize="9"
                      fill={C.t4}
                    >
                      {fmt(maxBar * (1 - pct))}
                    </text>
                  </g>
                ))}
                {barGroups.map((bg, i) => {
                  const gx =
                    PAD.l +
                    i * (cW / barGroups.length) +
                    (cW / barGroups.length - barW2) / 2;
                  const priH = (bg.pri / maxBar) * cH;
                  const intH = (bg.int / maxBar) * cH;
                  const stackY = PAD.t + cH - priH - intH;
                  return (
                    <g
                      key={i}
                      onMouseEnter={() => setHov(i)}
                      onMouseLeave={() => setHov(null)}
                      style={{ cursor: "pointer" }}
                    >
                      <rect
                        x={gx}
                        y={PAD.t + cH - intH}
                        width={barW2}
                        height={intH}
                        rx={2}
                        fill={C.dan}
                        opacity={hov === i ? 1 : 0.8}
                      />
                      <rect
                        x={gx}
                        y={PAD.t + cH - intH - priH}
                        width={barW2}
                        height={priH}
                        rx={2}
                        fill={C.suc}
                        opacity={hov === i ? 1 : 0.8}
                      />
                      <text
                        x={gx + barW2 / 2}
                        y={H - 6}
                        textAnchor="middle"
                        fontSize="9"
                        fill={C.t4}
                      >
                        {bg.label}
                      </text>
                      {hov === i && (
                        <g>
                          <rect
                            x={gx - 10}
                            y={stackY - 48}
                            width={80}
                            height={44}
                            rx={5}
                            fill={C.t1}
                            opacity=".93"
                          />
                          <text
                            x={gx + 30}
                            y={stackY - 32}
                            textAnchor="middle"
                            fontSize="8"
                            fill={C.t4}
                          >
                            {bg.label}
                          </text>
                          <text
                            x={gx + 30}
                            y={stackY - 18}
                            textAnchor="middle"
                            fontSize="9"
                            fill="#86EFAC"
                          >
                            P {fmt(bg.pri)}
                          </text>
                          <text
                            x={gx + 30}
                            y={stackY - 6}
                            textAnchor="middle"
                            fontSize="9"
                            fill="#FCA5A5"
                          >
                            I {fmt(bg.int)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* ── DONUT CHART ── */}
          {chartType === "donut" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 28,
                padding: "8px 0",
                flexWrap: "wrap",
              }}
            >
              <div style={{ flexShrink: 0 }}>
                <svg width="180" height="180" viewBox="0 0 180 180">
                  <circle
                    cx={donutCX}
                    cy={donutCY}
                    r={donutR}
                    fill="none"
                    stroke={C.border}
                    strokeWidth="20"
                  />
                  {/* Principal paid */}
                  <circle
                    cx={donutCX}
                    cy={donutCY}
                    r={donutR}
                    fill="none"
                    stroke={C.suc}
                    strokeWidth="20"
                    strokeDasharray={`${seg1.toFixed(1)} ${circ.toFixed(1)}`}
                    strokeDashoffset={(circ / 4).toFixed(1)}
                    strokeLinecap="butt"
                  />
                  {/* Interest paid */}
                  <circle
                    cx={donutCX}
                    cy={donutCY}
                    r={donutR}
                    fill="none"
                    stroke={C.dan}
                    strokeWidth="20"
                    strokeDasharray={`${seg2.toFixed(1)} ${circ.toFixed(1)}`}
                    strokeDashoffset={(circ / 4 - seg1).toFixed(1)}
                    strokeLinecap="butt"
                  />
                  {/* Remaining balance */}
                  <circle
                    cx={donutCX}
                    cy={donutCY}
                    r={donutR}
                    fill="none"
                    stroke={C.rp}
                    strokeWidth="20"
                    strokeDasharray={`${seg3.toFixed(1)} ${circ.toFixed(1)}`}
                    strokeDashoffset={(circ / 4 - seg1 - seg2).toFixed(1)}
                    strokeLinecap="butt"
                  />
                  <text
                    x={donutCX}
                    y={donutCY - 6}
                    textAnchor="middle"
                    fontSize="11"
                    fill={C.t4}
                  >
                    Balance
                  </text>
                  <text
                    x={donutCX}
                    y={donutCY + 10}
                    textAnchor="middle"
                    fontSize="15"
                    fill={C.t1}
                    fontWeight="700"
                    fontFamily="Sora"
                  >
                    {fmt(bal)}
                  </text>
                </svg>
              </div>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: isMobile ? 8 : 10,
                }}
              >
                {[
                  {
                    label: "Principal paid",
                    val: priPaid,
                    col: C.suc,
                    bg: C.sucBg,
                    b: C.sucB,
                    pct: Math.round((priPaid / activeLoan.original) * 100),
                  },
                  {
                    label: "Interest paid",
                    val: intPaid,
                    col: C.dan,
                    bg: C.danBg,
                    b: C.danB,
                    pct: Math.round((intPaid / activeLoan.original) * 100),
                  },
                  {
                    label: "Outstanding balance",
                    val: bal,
                    col: C.rp,
                    bg: C.lvL,
                    b: C.lv2,
                    pct: Math.round((bal / activeLoan.original) * 100),
                  },
                ].map((seg) => (
                  <div
                    key={seg.label}
                    style={{
                      background: seg.bg,
                      border: `1px solid ${seg.b}`,
                      borderRadius: 10,
                      padding: isMobile ? "10px 11px" : "10px 13px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: isMobile ? "column" : "row",
                        alignItems: isMobile ? "flex-start" : "center",
                        justifyContent: "space-between",
                        gap: isMobile ? 2 : 8,
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: isMobile ? 9 : 10,
                          color: C.t2,
                          fontWeight: 600,
                        }}
                      >
                        {seg.label}
                      </span>

                      <span
                        style={{
                          fontFamily: "'Sora',sans-serif",
                          fontSize: isMobile ? 15 : 14,
                          fontWeight: 700,
                          color: seg.col,
                          lineHeight: 1.15,
                        }}
                      >
                        {fmt(seg.val)}
                      </span>
                    </div>

                    <div
                      style={{
                        height: 5,
                        background: "rgba(0,0,0,.07)",
                        borderRadius: 3,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: 5,
                          width: `${seg.pct}%`,
                          background: seg.col,
                          borderRadius: 3,
                        }}
                      />
                    </div>

                    <div style={{ fontSize: 9, color: C.t4, marginTop: 3 }}>
                      {seg.pct}% of original loan
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ── TABLE VIEW ── */}
      {view === "table" && (
        <Card>
          <div
            style={{
              display: "flex",
              flexDirection: isMobile ? "column" : "row",
              justifyContent: "space-between",
              alignItems: isMobile ? "stretch" : "center",
              gap: isMobile ? 10 : 0,
              marginBottom: 10,
            }}
          >
            <div>
              <SL style={{ margin: 0 }}>Repayment schedule · {activeLoan.name}</SL>

              <div style={{ fontSize: 9, color: C.t4, marginTop: 2 }}>
                {activeLoan.rate}% p.a. · {fmt(activeLoan.debit)}/mo · {activeLoan.lender} · Debit day {activeLoan.dueDay} · indicative preview schedule
              </div>
            </div>

            <div
              style={{
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <OutlineButton
                style={{
                  fontSize: 10,
                  padding: "5px 10px",
                }}
                onClick={() => setShowAll(!showAll)}
              >
                <i className="ti ti-list" style={{ fontSize: 11 }} />
                {showAll ? "Show fewer" : `Show all ${sch.length}`}
              </OutlineButton>

              <OutlineButton
                style={{
                  fontSize: 10,
                  padding: "5px 10px",
                }}
              >
                <i className="ti ti-download" style={{ fontSize: 11 }} />
                Export
              </OutlineButton>
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: 530 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "32px 80px 72px 68px 65px 75px 60px",
                  gap: 5,
                  padding: "5px 6px",
                  background: "#F5F3FF",
                  borderRadius: "6px 6px 0 0",
                  border: `1px solid ${C.border}`,
                }}
              >
                {[
                  "#",
                  "Date",
                  "Payment",
                  "Principal",
                  "Interest",
                  "Cum. int.",
                  "Balance",
                ].map((h) => (
                  <div
                    key={h}
                    style={{
                      fontSize: 8,
                      fontWeight: 700,
                      color: C.t4,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    {h}
                  </div>
                ))}
              </div>
              {(() => {
                let cumInt = 0;
                return shown.map((r, i) => {
                  cumInt += r.int;
                  return (
                    <div
                      key={r.mo}
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "32px 80px 72px 68px 65px 75px 60px",
                        gap: 5,
                        padding: "6px 6px",
                        borderBottom: `1px solid ${C.border}`,
                        background:
                          i === paid - 1
                            ? "#F0FDF4"
                            : i % 2 === 0
                              ? "transparent"
                              : "#FAFAFF",
                      }}
                    >
                      <span style={{ fontSize: 10, color: C.t4 }}>{r.mo}</span>
                      <span style={{ fontSize: 10, color: C.t3 }}>
                        {r.date}
                      </span>
                      <span
                        style={{ fontSize: 10, fontWeight: 600, color: C.t1 }}
                      >
                        {fmt(r.pmt)}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          color: C.suc,
                          fontWeight: 500,
                        }}
                      >
                        {fmt(r.pri)}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          color: C.dan,
                          fontWeight: 500,
                        }}
                      >
                        {fmt(r.int)}
                      </span>
                      <span style={{ fontSize: 10, color: C.t3 }}>
                        {fmt(cumInt)}
                      </span>
                      <span
                        style={{ fontSize: 10, color: C.rp, fontWeight: 500 }}
                      >
                        {fmt(r.bal)}
                      </span>
                    </div>
                  );
                });
              })()}
              {!showAll && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "8px 0",
                    fontSize: 10,
                    color: C.t4,
                    background: "#FAFAFF",
                  }}
                >
                  Showing 12 of {sch.length} scheduled dates ·{" "}
                  <button
                    onClick={() => setShowAll(true)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: C.rp,
                      fontSize: 10,
                      fontWeight: 600,
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                  >
                    Show all
                  </button>
                </div>
              )}
            </div>
          </div>
          <div
            style={{
              fontSize: 10,
              color: C.t3,
              marginTop: 10,
              paddingTop: 10,
              borderTop: `1px solid ${C.border}`,
              display: "flex",
              gap: 12,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: C.suc,
                  display: "inline-block",
                }}
              />{" "}
              Principal
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: C.dan,
                  display: "inline-block",
                }}
              />{" "}
              Interest
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: C.rp,
                  display: "inline-block",
                }}
              />{" "}
              Balance
            </span>
            <span
              style={{
                background: C.sucBg,
                padding: "1px 8px",
                borderRadius: 4,
                border: `1px solid ${C.sucB}`,
                fontSize: 9,
                color: C.suc,
              }}
            >
              Green row = current month
            </span>
          </div>
        </Card>
      )}

      {/* Lender + Actions */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 9 }}>
        <Card>
          <SL>Lender & direct debit</SL>
          <Row label="Facility" value={activeLoan.name} icon={activeLoan.icon} />
          <Row label="Lender" value={activeLoan.lender} icon="ti-building-bank" />
          <Row label="Helpline" value={activeLoan.phone} icon="ti-phone" />
          <Row label="Loan reference" value={activeLoan.reference} icon="ti-hash" />
          <Divider />
          <Row label="Direct debit account" value={activeLoan.bank} icon="ti-building-bank" />
          <Row label="BSB" value={activeLoan.bsb} icon="ti-hash" />
          <Row label="Masked account" value={activeLoan.account} icon="ti-credit-card" />
          <Row label="Scheduled date" value={`${activeLoan.dueDay}${activeLoan.dueDay === 1 ? "st" : activeLoan.dueDay === 2 ? "nd" : activeLoan.dueDay === 3 ? "rd" : "th"} monthly`} icon="ti-calendar-repeat" />
        </Card>
        <Card>
          <SL>Actions</SL>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <PrimaryButton
              onClick={() => setShowPayout(true)}
              style={{ width: "100%", justifyContent: "center", fontSize: 10 }}
            >
              <i className="ti ti-calculator" style={{ fontSize: 12 }} />
              Request payout quote
            </PrimaryButton>
            <OutlineButton
              onClick={() => setShowContract(true)}
              style={{ width: "100%", justifyContent: "center", fontSize: 10 }}
            >
              <i className="ti ti-file-certificate" style={{ fontSize: 12 }} />
              View loan contract
            </OutlineButton>
            <OutlineButton
              onClick={() => window.location.assign(`tel:${activeLoan.phone.replaceAll(" ", "")}`)}
              style={{ width: "100%", justifyContent: "center", fontSize: 10 }}
            >
              <i className="ti ti-phone" style={{ fontSize: 12 }} />
              Call {activeLoan.lender}
            </OutlineButton>
            <OutlineButton
              onClick={() => setShowStmt(true)}
              style={{ width: "100%", justifyContent: "center", fontSize: 10 }}
            >
              <i className="ti ti-download" style={{ fontSize: 12 }} />
              Download statement
            </OutlineButton>
          </div>
        </Card>
      </div>
    </div>
  );
}
