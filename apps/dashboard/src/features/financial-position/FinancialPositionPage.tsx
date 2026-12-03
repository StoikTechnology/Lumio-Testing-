import { assetUrl } from "@/shared/lib/assetUrl";
import { useState } from "react";
import {
  ArrowDownRight,
  Banknote,
  BriefcaseBusiness,
  Calculator,
  CarFront,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  CreditCard,
  House,
  Landmark,
  PiggyBank,
  ReceiptText,
  Sparkles,
  Wallet,
} from "lucide-react";
import AnikaMark from "@/assets/logo/AnikaLogo.webp";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";
import { fmt } from "@/shared/lib/format";
import { Card } from "@/shared/ui/Card";
import { PageKey } from "@/navigation/pageMap";
import { useMember } from "@/shared/member/MemberContext";
import { memberFinances } from "@/shared/member/memberData";

interface FinancialPositionPageProps {
  navigate?: (page: PageKey) => void;
}

const money = (value: number) => fmt(value);

function MetricTile({
  icon: Icon,
  label,
  value,
  note,
  tint,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  note: string;
  tint: string;
}) {
  return (
    <div className="fp-metric">
      <div className="fp-metric-top">
        <span className="fp-icon" style={{ color: tint, background: `${tint}12` }}>
          <Icon size={17} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="fp-metric-label">{label}</span>
      </div>
      <div className="fp-metric-value" style={{ color: value.startsWith("(") ? C.dan : undefined }}>{value}</div>
      <div className="fp-metric-note">{note}</div>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="fp-detail-row">
      <span className="fp-detail-icon"><Icon size={15} strokeWidth={1.9} /></span>
      <span className="fp-detail-label">{label}</span>
      <strong style={{ color: value.startsWith("(") ? C.dan : tone ?? C.t1 }}>{value}</strong>
    </div>
  );
}

export default function FinancialPositionPage({
  navigate,
}: FinancialPositionPageProps) {
  const { isMobile, isTablet } = useViewport();
  const [showMethod, setShowMethod] = useState(false);
  const { member } = useMember();
  const mine = member ? memberFinances(member) : null;
  const grossIncome = mine ? mine.grossIncome : 173800;
  const tax = mine ? mine.tax : 47800;
  const netIncome = grossIncome - tax;
  const monthlyTakeHome = Math.round(netIncome / 12);
  const livingCosts = mine ? mine.livingCosts + mine.housing : 4200;
  const repayments = mine ? mine.repayments : 3850;
  const monthlySurplus = monthlyTakeHome - livingCosts - repayments;
  const estimatedPower = Math.max(0, Math.round(monthlySurplus * 4.8 * 12));
  const debtToIncome = monthlyTakeHome > 0 ? Math.round((repayments / monthlyTakeHome) * 100) : 0;
  const surplusRatio = monthlyTakeHome > 0 ? Math.round((monthlySurplus / monthlyTakeHome) * 100) : 0;
  // For a member, the loan they've applied for is shown against their estimated capacity.
  const usedPower = mine ? member?.application?.amount ?? 0 : 52000;
  const availablePower = Math.max(estimatedPower - usedPower, 0);
  const usedPct = estimatedPower > 0 ? Math.min(100, Math.round((usedPower / estimatedPower) * 100)) : 0;
  const assetTotal = mine ? member!.assets.total : 1548000;
  const liabilityTotal = mine ? member!.liabilities.total : 1000000;
  const netWorth = assetTotal - liabilityTotal;
  const firstName = member?.person.firstName ?? "Moses";
  const propertyValue = member ? member.assets.rows.filter((row) => row.kind === "realestate").reduce((total, row) => total + row.value, 0) : 1400000;
  const mortgageBalance = member ? member.liabilities.rows.filter((row) => /mortgage|home loan|homeloan/i.test(`${row.kind} ${row.label}`)).reduce((total, row) => total + row.value, 0) : 930000;
  const lvr = propertyValue > 0 ? Math.round((mortgageBalance / propertyValue) * 100) : null;
  const updated = member?.journeySavedAt ? new Date(member.journeySavedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "20 Oct 2026";

  return (
    <div className="financial-position-page">
      <style>{`
        .financial-position-page { color: ${C.t1}; }
        .fp-page-intro { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; margin:0 2px 16px; }
        .fp-eyebrow { color:${C.rp}; font-size:10px; letter-spacing:.09em; font-weight:800; text-transform:uppercase; margin-bottom:5px; }
        .fp-title { font-family:'Sora',sans-serif; font-weight:800; font-size:20px; line-height:1.22; letter-spacing:-.035em; margin:0; }
        .fp-description { color:${C.t3}; font-size:11px; line-height:1.5; margin:5px 0 0; }
        .fp-updated { flex-shrink:0; border:1px solid ${C.border}; border-radius:11px; background:rgba(255,255,255,.7); padding:8px 11px; color:${C.t3}; font-size:9px; }
        .fp-metric-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin-bottom:12px; }
        .fp-metric { min-width:0; border:1px solid ${C.border}; border-radius:16px; padding:13px 14px 12px; background:linear-gradient(180deg,#fff,#FCFBFF); box-shadow:0 5px 18px rgba(15,23,42,.035); }
        .fp-metric-top { display:flex; align-items:center; gap:8px; min-height:28px; }
        .fp-icon { width:29px; height:29px; border-radius:10px; display:grid; place-items:center; flex-shrink:0; }
        .fp-metric-label { color:${C.t3}; font-size:10px; font-weight:650; line-height:1.3; }
        .fp-metric-value { font-family:'Sora',sans-serif; font-size:19px; font-weight:800; letter-spacing:-.035em; margin-top:9px; }
        .fp-metric-note { color:${C.t4}; font-size:9px; margin-top:3px; }
        .fp-main-grid { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(320px,.9fr); gap:12px; align-items:stretch; margin-bottom:12px; }
        .fp-panel { border:1px solid ${C.border}; border-radius:18px; padding:16px; background:#fff; box-shadow:0 6px 22px rgba(15,23,42,.035); min-width:0; }
        .fp-panel-heading { display:flex; align-items:center; gap:10px; margin-bottom:12px; }
        .fp-panel-heading h3 { font-family:'Sora',sans-serif; font-size:13px; line-height:1.3; margin:0; font-weight:750; }
        .fp-panel-heading p { color:${C.t3}; font-size:9px; margin:3px 0 0; line-height:1.4; }
        .fp-power-card { border-radius:15px; padding:14px 15px; background:linear-gradient(120deg,#11163A 0%,#30205F 56%,#6139BD 100%); color:#fff; position:relative; overflow:hidden; }
        .fp-power-card:after { content:''; position:absolute; width:190px; height:190px; right:-70px; top:-115px; border-radius:50%; background:rgba(168,85,247,.24); filter:blur(2px); }
        .fp-power-top { position:relative; z-index:1; display:flex; justify-content:space-between; gap:12px; align-items:flex-start; }
        .fp-power-label { color:rgba(255,255,255,.74); font-size:9px; font-weight:650; }
        .fp-power-value { font-family:'Sora',sans-serif; font-size:25px; font-weight:800; letter-spacing:-.04em; margin-top:4px; }
        .fp-power-sub { color:rgba(255,255,255,.7); font-size:9px; margin-top:2px; }
        .fp-power-chip { background:rgba(255,255,255,.13); border:1px solid rgba(255,255,255,.18); border-radius:10px; padding:7px 9px; font-size:9px; color:#fff; white-space:nowrap; }
        .fp-progress { height:8px; border-radius:99px; background:rgba(255,255,255,.2); overflow:hidden; margin-top:13px; position:relative; z-index:1; }
        .fp-progress > span { display:block; height:100%; border-radius:inherit; background:linear-gradient(90deg,#C4B5FD,#F0ABFC); }
        .fp-progress-labels { display:flex; justify-content:space-between; gap:8px; position:relative; z-index:1; color:rgba(255,255,255,.75); font-size:9px; margin-top:5px; }
        .fp-health-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:10px; }
        .fp-health { border:1px solid ${C.border}; background:#FAFAFE; border-radius:12px; padding:10px; min-width:0; }
        .fp-health-label { color:${C.t3}; font-size:9px; line-height:1.3; }
        .fp-health-value { font-family:'Sora',sans-serif; font-size:15px; font-weight:800; margin-top:4px; }
        .fp-health-note { color:${C.t4}; font-size:8px; margin-top:2px; }
        .fp-anika { border:1px solid #D9CCFF; border-radius:18px; padding:15px; background:linear-gradient(145deg,#F7F3FF 0%,#F9FAFF 70%,#EEF5FF 100%); display:flex; flex-direction:column; min-width:0; }
        .fp-anika-head { display:flex; align-items:center; gap:9px; margin-bottom:10px; }
        .fp-anika-logo { width:35px; height:35px; object-fit:contain; border-radius:11px; background:#fff; padding:4px; box-shadow:0 3px 12px rgba(124,58,237,.12); }
        .fp-anika-label { color:${C.rp}; font-size:9px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
        .fp-anika-title { font-family:'Sora',sans-serif; font-size:13px; font-weight:750; margin-top:2px; }
        .fp-anika-copy { color:${C.t2}; font-size:10.5px; line-height:1.62; margin:0; }
        .fp-anika-copy strong { color:${C.rp}; }
        .fp-insight-list { display:grid; gap:7px; margin-top:12px; }
        .fp-insight { display:flex; align-items:flex-start; gap:8px; padding:8px 9px; border:1px solid rgba(196,181,253,.55); border-radius:11px; background:rgba(255,255,255,.68); color:${C.t2}; font-size:9px; line-height:1.4; }
        .fp-insight svg { flex-shrink:0; color:${C.rp}; margin-top:1px; }
        .fp-anika-actions { display:flex; flex-wrap:wrap; gap:7px; margin-top:auto; padding-top:12px; }
        .fp-link-button { border:1px solid #D8CCFA; background:#fff; color:${C.rp}; border-radius:10px; padding:7px 10px; font-family:inherit; font-weight:700; font-size:9px; cursor:pointer; display:inline-flex; align-items:center; gap:6px; }
        .fp-link-button:hover { background:#F6F1FF; }
        .fp-section-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-bottom:12px; }
        .fp-section-title { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
        .fp-section-title h3 { font-family:'Sora',sans-serif; font-size:12px; margin:0; font-weight:750; }
        .fp-detail-row { display:grid; grid-template-columns:29px minmax(0,1fr) auto; align-items:center; gap:9px; min-height:38px; border-bottom:1px solid #F1F3F7; }
        .fp-detail-row:last-child { border-bottom:0; }
        .fp-detail-icon { display:grid; place-items:center; width:27px; height:27px; border-radius:9px; color:${C.rp}; background:#F4EFFF; }
        .fp-detail-label { color:${C.t3}; font-size:10px; line-height:1.35; }
        .fp-detail-row strong { color:${C.t1}; font-size:10.5px; text-align:right; }
        .fp-total-row { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:9px; margin-top:6px; border-top:1px solid ${C.border}; }
        .fp-total-row span { color:${C.t3}; font-size:10px; font-weight:700; }
        .fp-total-row strong { font-family:'Sora',sans-serif; font-size:14px; }
        .fp-method { margin-top:12px; border-top:1px solid ${C.border}; padding-top:10px; }
        .fp-method-toggle { width:100%; border:0; background:transparent; padding:2px 0; cursor:pointer; color:${C.t3}; display:flex; align-items:center; gap:6px; text-align:left; font-family:inherit; font-weight:600; font-size:9px; }
        .fp-method-content { color:${C.t3}; font-size:9px; line-height:1.55; padding:8px 2px 0; }
        .fp-disclaimer { color:${C.t4}; font-size:9px; line-height:1.5; margin:4px 2px 0; }
        @media(max-width:1100px) { .fp-metric-grid{grid-template-columns:repeat(2,minmax(0,1fr));} .fp-main-grid{grid-template-columns:1fr;} }
        @media(max-width:767px) { .fp-page-intro{align-items:flex-start; flex-direction:column; gap:9px;} .fp-updated{align-self:flex-start;} .fp-title{font-size:18px;} .fp-metric-grid{gap:8px;} .fp-metric{padding:11px;} .fp-metric-value{font-size:17px;} .fp-section-grid{grid-template-columns:1fr;} .fp-health-grid{gap:6px;} .fp-health{padding:8px;} .fp-health-value{font-size:13px;} .fp-panel{padding:13px;} .fp-anika{padding:13px;} }
      `}</style>

      <header className="fp-page-intro">
        <div>
          <div className="fp-eyebrow">Your financial picture</div>
          <h1 className="fp-title">A clearer view of your finances</h1>
          <p className="fp-description">Income, commitments and estimated borrowing power in one place.</p>
        </div>
        <div className="fp-updated">{member ? "From your application" : "Figures last updated"} · {updated}</div>
      </header>

      <section className="fp-metric-grid" aria-label="Financial summary">
        <MetricTile icon={BriefcaseBusiness} label="Gross annual income" value={money(grossIncome)} note={member ? member.income.rows.map((row) => row.label).join(", ") || "Add your income" : "Salary, rent and other income"} tint="#7C3AED" />
        <MetricTile icon={Banknote} label="Monthly take-home" value={money(monthlyTakeHome)} note="After estimated tax" tint="#047857" />
        <MetricTile icon={ChartNoAxesCombined} label="Net worth" value={money(netWorth)} note="Assets less liabilities" tint="#2563EB" />
        <MetricTile icon={Wallet} label="Monthly surplus" value={money(monthlySurplus)} note="After costs and repayments" tint="#0891B2" />
      </section>

      <section className="fp-main-grid">
        <Card style={{ margin: 0, padding: 0, overflow: "hidden" }}>
          <div className="fp-panel" style={{ border: 0, boxShadow: "none", borderRadius: 0, padding: 16 }}>
            <div className="fp-panel-heading">
              <span className="fp-icon" style={{ color: C.rp, background: "#F3E8FF" }}><Calculator size={17} /></span>
              <div style={{ flex: 1 }}><h3>Estimated borrowing power</h3><p>An indicative estimate based on the figures shown below</p></div>
              <CircleHelp size={16} color={C.t4} aria-label="About this estimate" />
            </div>
            <div className="fp-power-card">
              <div className="fp-power-top">
                <div><div className="fp-power-label">Maximum estimated borrowing</div><div className="fp-power-value">{money(estimatedPower)}</div><div className="fp-power-sub">{member ? "The loan you've applied for, shown against estimated capacity" : "Current loan balance shown against estimated capacity"}</div></div>
                <span className="fp-power-chip">Indicative only</span>
              </div>
              <div className="fp-progress" aria-label={`${usedPct} percent of estimated capacity used`}><span style={{ width: `${usedPct}%` }} /></div>
              <div className="fp-progress-labels"><span>{money(usedPower)} {member ? "applied for" : "utilised"}</span><span>{money(availablePower)} estimated headroom</span></div>
            </div>

            <div className="fp-health-grid">
              <div className="fp-health"><div className="fp-health-label">Debt-to-income</div><div className="fp-health-value" style={{ color: C.suc }}>{debtToIncome}%</div><div className="fp-health-note">Current repayments vs take-home</div></div>
              <div className="fp-health"><div className="fp-health-label">Surplus ratio</div><div className="fp-health-value" style={{ color: C.suc }}>{surplusRatio}%</div><div className="fp-health-note">Monthly buffer after outgoings</div></div>
              <div className="fp-health"><div className="fp-health-label">Home loan LVR</div><div className="fp-health-value" style={{ color: C.inf }}>{lvr == null ? "—" : `${lvr}%`}</div><div className="fp-health-note">{lvr == null ? "No property entered" : "Equity estimate from property values"}</div></div>
            </div>

            <div className="fp-method">
              <button className="fp-method-toggle" type="button" aria-expanded={showMethod} onClick={() => setShowMethod((value) => !value)}>
                <ChevronDown size={14} style={{ transform: showMethod ? "rotate(180deg)" : undefined, transition: "transform .15s" }} />
                How this estimate is calculated
              </button>
              {showMethod && <div className="fp-method-content">Monthly net income of {money(monthlyTakeHome)} (after estimated tax and Medicare levy) less {money(livingCosts)} estimated living costs{member ? " including rent or board" : ""} and {money(repayments)} existing repayments leaves {money(monthlySurplus)} monthly surplus. The estimate applies a 4.8× annual surplus factor. A lender will assess your full application, expenses, credit history, product rules and assessment rate before making a decision.</div>}
            </div>
          </div>
        </Card>

        <aside className="fp-anika" aria-label="Anika AI financial insight">
          <div className="fp-anika-head">
            <img src={assetUrl(AnikaMark)} alt="Anika AI" className="fp-anika-logo" />
            <div><div className="fp-anika-label">Anika AI · Financial insight</div><div className="fp-anika-title">Your numbers, explained</div></div>
          </div>
          <p className="fp-anika-copy">
            {firstName}, based on the figures in your profile, you have an estimated <strong style={{ color: monthlySurplus < 0 ? C.dan : undefined }}>{money(monthlySurplus)} monthly surplus</strong> after living costs and current repayments. That supports an indicative borrowing estimate of <strong style={{ color: estimatedPower < 0 ? C.dan : undefined }}>{money(estimatedPower)}</strong>. Your {debtToIncome}% debt-to-income indicator{lvr == null ? "" : ` and ${lvr}% home loan LVR`} {lvr == null ? "is" : "are"} useful context, but lenders use their own assessment rules.
          </p>
          <div className="fp-insight-list">
            <div className="fp-insight"><CheckCircle2 size={14} /><span>Your estimated monthly buffer is {surplusRatio}% of take-home pay.</span></div>
            {member?.application?.lender?.monthly ? <div className="fp-insight"><ArrowDownRight size={14} /><span>Your new {member.application.productLabel.toLowerCase()} would add about {money(member.application.lender.monthly)} a month, leaving about {money(monthlySurplus - member.application.lender.monthly)}.</span></div> : <div className="fp-insight"><ArrowDownRight size={14} /><span>Current repayments of {money(repayments)} per month are the largest pressure on your estimate.</span></div>}
            <div className="fp-insight"><Sparkles size={14} /><span>Updating living costs and credit card commitments can make this estimate more useful.</span></div>
          </div>
          <div className="fp-anika-actions">
            <button type="button" className="fp-link-button" onClick={() => navigate?.("My Profile")}><BriefcaseBusiness size={13} /> Review my details</button>
            <button type="button" className="fp-link-button" onClick={() => navigate?.("My Loans")}><CreditCard size={13} /> Review my loans</button>
          </div>
        </aside>
      </section>

      <section className="fp-section-grid">
        <Card style={{ margin: 0 }}>
          <div className="fp-section-title"><span className="fp-icon" style={{ color: "#047857", background: "#ECFDF5" }}><Landmark size={16} /></span><h3>Income breakdown</h3></div>
          {member ? (member.income.rows.length ? member.income.rows.map((row) => <DetailRow key={row.label} icon={/rent/i.test(row.kind) ? House : /wage|salary|self/i.test(row.kind) ? BriefcaseBusiness : PiggyBank} label={`${row.label} · gross`} value={`${money(row.value)} / yr`} />) : <DetailRow icon={BriefcaseBusiness} label="No income entered yet" value="—" />) : <>
          <DetailRow icon={BriefcaseBusiness} label="Base salary · gross" value="$145,000 / yr" />
          <DetailRow icon={House} label="Rental income · 80% assessed" value="$19,200 / yr" />
          <DetailRow icon={PiggyBank} label="Other income" value="$4,800 / yr" /></>}
          <DetailRow icon={ReceiptText} label="Estimated tax" value={money(-tax) + " / yr"} tone={C.dan} />
          <div className="fp-total-row"><span>Estimated net assessable income</span><strong style={{ color: netIncome < 0 ? C.dan : C.suc }}>{money(netIncome)}</strong></div>
        </Card>

        <Card style={{ margin: 0 }}>
          <div className="fp-section-title"><span className="fp-icon" style={{ color: "#B45309", background: "#FFFBEB" }}><Wallet size={16} /></span><h3>Monthly cash flow</h3></div>
          <DetailRow icon={Banknote} label="Take-home pay" value={money(monthlyTakeHome)} tone={C.suc} />
          {mine ? <>
          <DetailRow icon={ReceiptText} label={member!.expenses.benchmarkMonthly && member!.expenses.benchmarkMonthly > member!.expenses.monthlyTotal ? "Living costs (household benchmark)" : "Living costs you told us"} value={money(-mine.livingCosts)} tone={C.dan} />
          {mine.housing > 0 && <DetailRow icon={House} label="Rent or board" value={money(-mine.housing)} tone={C.dan} />}
          {mine.commitments.map((row) => <DetailRow key={row.label} icon={/card/i.test(row.label) ? CreditCard : /car|vehicle/i.test(row.label) ? CarFront : /mortgage|home/i.test(row.label) ? House : Landmark} label={row.label} value={money(-row.monthly)} tone={C.dan} />)}
          </> : <>
          <DetailRow icon={ReceiptText} label="Estimated living costs" value={money(-livingCosts)} tone={C.dan} />
          <DetailRow icon={House} label="Home mortgage" value={money(-2271)} tone={C.dan} />
          <DetailRow icon={CarFront} label="Vehicle loan" value={money(-1039)} tone={C.dan} />
          <DetailRow icon={CreditCard} label="Credit card commitment" value={money(-540)} tone={C.dan} /></>}
          <div className="fp-total-row"><span>Estimated monthly surplus</span><strong style={{ color: monthlySurplus < 0 ? C.dan : C.suc }}>{money(monthlySurplus)}</strong></div>
        </Card>
      </section>

      <section className="fp-section-grid">
        <Card style={{ margin: 0 }}>
          <div className="fp-section-title"><span className="fp-icon" style={{ color: "#2563EB", background: "#EFF6FF" }}><ChartNoAxesCombined size={16} /></span><h3>Assets</h3></div>
          {member ? (member.assets.rows.length ? member.assets.rows.map((row, index) => <DetailRow key={`${row.label}-${index}`} icon={row.kind === "realestate" ? House : row.kind === "vehicles" ? CarFront : PiggyBank} label={row.label} value={money(row.value)} />) : <DetailRow icon={PiggyBank} label="No assets entered" value="$0" />) : <>
          <DetailRow icon={House} label="Home and investment property" value="$1,400,000" />
          <DetailRow icon={CarFront} label="Vehicles" value="$80,000" />
          <DetailRow icon={PiggyBank} label="Savings and investments" value="$68,000" /></>}
          <div className="fp-total-row"><span>Total assets</span><strong>{money(assetTotal)}</strong></div>
        </Card>
        <Card style={{ margin: 0 }}>
          <div className="fp-section-title"><span className="fp-icon" style={{ color: C.dan, background: C.danBg }}><CreditCard size={16} /></span><h3>Liabilities</h3></div>
          {member ? (member.liabilities.rows.length ? member.liabilities.rows.map((row, index) => <DetailRow key={`${row.label}-${index}`} icon={/card/i.test(row.label) ? CreditCard : /car|vehicle/i.test(row.label) ? CarFront : /mortgage|home/i.test(row.label) ? House : Landmark} label={row.label + (row.detail && /paid out/.test(row.detail) ? " · paid out by your new loan" : "")} value={money(row.value)} tone={C.dan} />) : <DetailRow icon={CreditCard} label="No debts entered" value="$0" />) : <>
          <DetailRow icon={House} label="Home and investment mortgages" value="$930,000" tone={C.dan} />
          <DetailRow icon={CarFront} label="Vehicle loan" value="$52,000" tone={C.dan} />
          <DetailRow icon={CreditCard} label="Credit card" value="$18,000" tone={C.dan} /></>}
          <div className="fp-total-row"><span>Total liabilities</span><strong style={{ color: C.dan }}>{money(liabilityTotal)}</strong></div>
        </Card>
      </section>
      <p className="fp-disclaimer">{member ? "These figures come from your application. Tax is estimated with 2025–26 resident rates and the Medicare levy. " : ""}These figures are estimates based on the {member ? "information you gave us" : "sample information shown"} and are for general guidance only. Borrowing power is not a loan offer or approval. A lender will verify your information and assess your individual circumstances.</p>
    </div>
  );
}
