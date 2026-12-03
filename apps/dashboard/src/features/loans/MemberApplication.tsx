import { useEffect, useState } from "react";
import { ChevronRight, ClipboardList } from "lucide-react";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";
import { fmt } from "@/shared/lib/format";
import type { PageKey } from "@/navigation/pageMap";
import type { MemberRecord, ReviewSection } from "@/shared/member/memberData";
import { APPLICATION_JOURNEY_STAGES, getApplicationJourney, subscribeToApplicationJourney } from "@/features/overview/applicationJourneyStore";

const card: React.CSSProperties = { minWidth: 0, padding: 13, border: "1px solid #E8E5F5", borderRadius: 13, background: "rgba(255,255,255,.84)" };
const label: React.CSSProperties = { color: C.t4, fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em" };
const value: React.CSSProperties = { marginTop: 4, color: C.t1, fontSize: 12, fontWeight: 750, overflowWrap: "anywhere" };
const money = (amount: number | null | undefined, cents = false) =>
  amount == null ? "—" : cents ? `$${amount.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : fmt(amount);

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter(([, text]) => text);
  return (
    <dl style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "7px 12px", margin: "10px 0 0", fontSize: 11 }}>
      {shown.map(([term, text]) => (
        <div key={term} style={{ display: "contents" }}>
          <dt style={{ color: C.t3 }}>{term}</dt>
          <dd style={{ margin: 0, color: C.t1, fontWeight: 650, textAlign: "right", overflowWrap: "anywhere" }}>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewGrid({ sections }: { sections: ReviewSection[] }) {
  const { isMobile } = useViewport();
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap: 9, marginTop: 10 }}>
      {sections.map((section) => (
        <section key={section.id} style={card} aria-label={section.title}>
          <strong style={{ display: "block", color: C.t1, fontSize: 12 }}>{section.title}</strong>
          {section.sub && <span style={{ display: "block", color: C.t3, fontSize: 10, marginTop: 3 }}>{section.sub}</span>}
          <Facts rows={section.fields.map((field) => [field.label, field.value])} />
        </section>
      ))}
    </div>
  );
}

/** The application the member made in the journey, with everything they told us. */
export function MemberApplication({ member, navigate }: { member: MemberRecord; navigate?: (page: PageKey) => void }) {
  const { isMobile } = useViewport();
  const app = member.application;
  const [journey, setJourney] = useState(() => getApplicationJourney());
  useEffect(() => subscribeToApplicationJourney(() => setJourney(getApplicationJourney())), []);

  if (!app) {
    return (
      <section aria-labelledby="no-application-title" style={{ ...card, marginBottom: 14, padding: isMobile ? 15 : 19 }}>
        <h2 id="no-application-title" style={{ margin: 0, font: "700 16px/1.35 'Sora',sans-serif", color: C.t1 }}>No application yet</h2>
        <p style={{ margin: "6px 0 12px", color: C.t3, fontSize: 12, lineHeight: 1.55 }}>
          When you apply, your loan details, lender matches and everything you tell us appear here.
        </p>
        <a href="../" style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 38, padding: "0 14px", borderRadius: 10, background: "linear-gradient(135deg,#7045E8,#4268E8)", color: "#fff", fontSize: 12, fontWeight: 750, textDecoration: "none" }}>
          Start an application <ChevronRight size={14} />
        </a>
      </section>
    );
  }

  const stageIndex = Math.max(0, APPLICATION_JOURNEY_STAGES.findIndex((stage) => stage.id === journey.currentStageId));
  const stage = APPLICATION_JOURNEY_STAGES[stageIndex];
  const lender = app.lender;
  const term = `${app.termMonths} months${app.termMonths % 12 === 0 ? ` (${app.termMonths / 12} years)` : ""}`;
  const answers = member.review.filter((section) => section.id !== "loan" && section.id !== "digital");

  return (
    <section aria-labelledby="member-application-title" style={{ position: "relative", overflow: "hidden", marginBottom: 14, padding: isMobile ? 15 : 19, border: "1px solid #DCD7FA", borderRadius: 19, background: "linear-gradient(125deg,#FFFFFF 0%,#F8F7FF 62%,#F1EEFF 100%)", boxShadow: "0 8px 24px rgba(48,35,116,.07)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
            <span style={{ display: "grid", placeItems: "center", width: 30, height: 30, borderRadius: 10, background: "#EEEAFE", color: C.rp }}><ClipboardList size={15} /></span>
            <span style={{ color: C.rp, fontSize: 10, fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase" }}>Your application</span>
          </div>
          <h2 id="member-application-title" style={{ margin: 0, font: "700 17px/1.35 'Sora',sans-serif", color: C.t1 }}>
            {app.vehicle ? app.asset : `${app.productLabel} · ${fmt(app.amount)}`}
          </h2>
          <div style={{ marginTop: 3, color: C.t3, fontSize: 11 }}>{app.applicationId} <span aria-hidden="true">·</span> {app.productLabel} <span aria-hidden="true">·</span> Started {app.started}</div>
        </div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 10px", border: "1px solid #CDC5F5", borderRadius: 99, background: "#F4F1FF", color: "#5E42C5", fontSize: 10, fontWeight: 750, whiteSpace: "nowrap" }}>
          <i className="ti ti-loader" aria-hidden="true" /> {stage.label}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: 8, marginTop: 14 }}>
        {[
          { l: "Amount requested", v: fmt(app.amount) },
          { l: "Loan term", v: term },
          { l: "Application type", v: app.jointApplicant ? "Joint application" : member.business ? "Business application" : "Sole applicant" },
          { l: lender?.chosen ? "Selected lender" : "Top match", v: lender ? lender.name : "Matching in progress" },
        ].map((item) => <div key={item.l} style={card}><div style={label}>{item.l}</div><div style={value}>{item.v}</div></div>)}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1fr) minmax(0,1fr)", gap: 9, marginTop: 10 }}>
        <section style={card} aria-label="Estimated repayment">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <div>
              <div style={label}>Estimated repayment</div>
              <div style={{ marginTop: 3, color: C.t1, font: "700 20px/1.2 'Sora',sans-serif" }}>
                {money(lender?.monthly)} <span style={{ color: C.t3, font: "600 10px Inter,sans-serif" }}>per month</span>
              </div>
              {lender?.weekly != null && <div style={{ color: C.t3, fontSize: 10, marginTop: 2 }}>About {money(lender.weekly)} a week</div>}
            </div>
            {lender?.rate != null && <span style={{ padding: "5px 7px", borderRadius: 8, background: "#F2F0FF", color: C.rp, fontSize: 10, fontWeight: 750 }}>{lender.rate.toFixed(2)}% p.a. est.</span>}
          </div>
          <Facts rows={[
            ["Lender", lender ? `${lender.name}${lender.chosen ? " · selected by you" : " · top match"}` : null],
            ["Product", lender?.product],
            ["Comparison rate", lender?.comparisonRate != null ? `${lender.comparisonRate.toFixed(2)}% p.a.` : null],
            ["Establishment fee", lender?.establishmentFee != null ? money(lender.establishmentFee, true) : null],
            ["Brokerage", lender?.brokerage != null ? money(lender.brokerage, true) : null],
            ["Account fee · monthly", lender?.monthlyFee != null ? money(lender.monthlyFee, true) : null],
            ["Estimated total repaid", lender?.totalCost != null ? money(lender.totalCost) : null],
            ["Lenders matched", app.lenderCount ? String(app.lenderCount) : null],
          ]} />
          <div style={{ marginTop: 9, color: C.t4, fontSize: 10, lineHeight: 1.45 }}>Estimates from your application. The lender confirms the final rate, repayments and fees in its formal offer.</div>
        </section>

        <section style={card} aria-label="Loan details">
          <strong style={{ color: C.t1, fontSize: 12 }}>Loan details</strong>
          <Facts rows={[
            ["Product", app.productLabel],
            ["Purpose", app.purpose],
            ["Security", app.security],
            ["Deposit", app.deposit ? fmt(app.deposit) : null],
            ["Balloon", app.balloon ? fmt(app.balloon) : null],
            ["Vehicle", app.vehicle ? [app.vehicle.condition, app.vehicle.year, app.vehicle.make, app.vehicle.model, app.vehicle.badge].filter(Boolean).join(" ") : null],
            ["Registration", app.vehicle?.rego],
            ["VIN", app.vehicle?.vin],
            [app.seller?.kind === "private" ? "Private seller" : "Dealership", app.seller?.name],
            ["Salesperson", app.seller?.contact],
            ["Seller phone", app.seller?.phone],
            ["Seller email", app.seller?.email],
            ["Joint applicant", app.jointApplicant ? `${app.jointApplicant.name}${app.jointApplicant.email ? ` · ${app.jointApplicant.email}` : ""}` : null],
            ...app.loanReview.filter((field) => !/^(product|loan amount|term|purpose|security|estimated|joint applicant|dealership|salesperson)/i.test(field.label)).map((field) => [field.label, field.value] as [string, string]),
          ]} />
          {app.digitalSecurity.length > 0 && <>
            <strong style={{ display: "block", marginTop: 12, color: C.t1, fontSize: 12 }}>Digital currency security</strong>
            <Facts rows={app.digitalSecurity.map((field) => [field.label, field.value])} />
          </>}
        </section>
      </div>

      {answers.length > 0 && (
        <details style={{ ...card, marginTop: 9 }}>
          <summary style={{ cursor: "pointer", color: C.t1, fontSize: 12, fontWeight: 750 }}>Everything you told us ({answers.length} sections)</summary>
          <p style={{ margin: "6px 0 0", color: C.t3, fontSize: 11 }}>Your answers as you confirmed them on the final summary. They're also in My Profile{member.business ? ", Financial Position and your business dashboard" : " and Financial Position"}.</p>
          <ReviewGrid sections={answers} />
        </details>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={() => navigate?.("My Documents")} style={{ display: "inline-flex", alignItems: "center", gap: 5, minHeight: 36, padding: "0 12px", border: "1px solid #D5CDF8", borderRadius: 10, background: "#fff", color: C.rp, fontSize: 11, fontWeight: 750, cursor: "pointer" }}>
          <i className="ti ti-folder" aria-hidden="true" /> My documents
        </button>
        <button type="button" onClick={() => navigate?.("Messaging")} style={{ display: "inline-flex", alignItems: "center", gap: 5, minHeight: 36, padding: "0 12px", border: "1px solid #D5CDF8", borderRadius: 10, background: "#fff", color: C.rp, fontSize: 11, fontWeight: 750, cursor: "pointer" }}>
          <i className="ti ti-message-circle" aria-hidden="true" /> Message your analyst <ChevronRight size={12} />
        </button>
      </div>
    </section>
  );
}
