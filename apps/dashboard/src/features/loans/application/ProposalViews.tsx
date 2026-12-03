import { useEffect, useState, type ReactNode } from "react";
import { fmt } from "@/shared/lib/format";
import { APPLICANTS, APPLICATION } from "./applicationData";
import { compareStructures, position, type LoanStructure } from "./loanStructure";
import {
  STATUS_LABEL,
  acceptProposal,
  declineProposal,
  effectiveStructure,
  markViewed,
  openProposal,
  readProposals,
  resetProposals,
  revertAcceptance,
  subscribeProposals,
  ORIGINAL_STRUCTURE,
  type Proposal,
  type ProposalState,
} from "./proposals";
import { formatDateTime } from "./jointApplication";
import { explainProposal, repaymentFacts } from "./anikaExplainer";

export const PROPOSAL_STYLES = `
.aip-prop{margin-top:14px;border:1.5px solid #C4B5FD;border-radius:16px;background:linear-gradient(120deg,#FFFFFF,#F5F1FF);overflow:hidden}
.aip-prop-top{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;padding:14px 15px}
.aip-prop-top h3{font:700 13.5px/1.35 Sora,Inter,sans-serif;margin:3px 0 0}
.aip-prop-kicker{display:inline-flex;align-items:center;gap:6px;color:#6D28D9;font-size:9px;font-weight:800;letter-spacing:.07em;text-transform:uppercase}
.aip-prop-kicker b{padding:3px 7px;border-radius:99px;background:#7C3AED;color:#fff;letter-spacing:.04em}
.aip-prop-from{margin-top:4px;color:#64748B;font-size:10px}
.aip-delta{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}
.aip-delta span{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:9px;font-size:10px;font-weight:700;background:#F1F5F9;color:#334155}
.aip-delta .good{background:#ECFDF5;color:#047857}
.aip-delta .bad{background:#FEF2F2;color:#B91C1C}
.aip-prop-body{padding:0 15px 15px}
.aip-cmp{width:100%;border-collapse:separate;border-spacing:0;font-size:10.5px;border:1px solid #E8E5F5;border-radius:12px;overflow:hidden;background:#fff}
.aip-cmp th,.aip-cmp td{padding:8px 10px;text-align:left;border-bottom:1px solid #F0EEF7;vertical-align:top}
.aip-cmp thead th{background:#F8F7FD;color:#64748B;font-size:9px;text-transform:uppercase;letter-spacing:.05em}
.aip-cmp thead th:last-child{color:#6D28D9}
.aip-cmp tbody th{color:#64748B;font-weight:600;width:34%}
.aip-cmp td:last-child{font-weight:700;background:#FCFBFF}
.aip-cmp tr:last-child th,.aip-cmp tr:last-child td{border-bottom:0}
.aip-cmp small{display:block;font-weight:600;font-size:9px;margin-top:2px}
.aip-cmp .good{color:#047857}
.aip-cmp .bad{color:#B91C1C}
.aip-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}
.aip-list{margin:6px 0 0;padding-left:17px;list-style:disc;color:#334155;font-size:10.5px;line-height:1.55}
.aip-list li,.aip-steps li{margin-bottom:3px}
.aip-quote{margin-top:10px;padding:11px 12px;border-left:3px solid #7C3AED;border-radius:0 10px 10px 0;background:#fff;color:#1E293B;font-size:10.5px;line-height:1.6}
.aip-quote b{display:block;color:#6D28D9;font-size:9px;letter-spacing:.05em;text-transform:uppercase;margin-bottom:3px}
.aip-steps{margin:6px 0 0;padding-left:17px;list-style:decimal;color:#475569;font-size:10px;line-height:1.6}
.aip-check{display:flex;gap:8px;align-items:flex-start;padding:9px 10px;border:1px solid #E2E8F0;border-radius:10px;font-size:10.5px;line-height:1.45;cursor:pointer}
.aip-check input{margin-top:2px;flex:0 0 auto}
.aip-hist{margin-top:12px;font-size:10.5px}
.aip-hist summary{cursor:pointer;color:#5E42C5;font-weight:700}
.aip-hist-item{margin-top:8px;padding:10px 11px;border:1px solid #ECEAF5;border-radius:11px;background:#fff}
.aip-hist-item ol{margin:6px 0 0;padding-left:16px;list-style:decimal;color:#64748B;font-size:9.5px;line-height:1.6}
.aip-revised{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:99px;background:#EDE9FE;color:#6D28D9;font-size:9px;font-weight:800}
.aip-outgo{display:flex;justify-content:space-between;gap:8px;margin-top:10px;padding:9px 11px;border-radius:10px;background:#F8FAFC;font-size:10px;color:#475569}
.aip-outgo b{color:#0A0F2C}
.aip-modal--wide{width:min(860px,100%)}
.aip-tabs{display:flex;gap:4px;padding:4px;margin:4px 0 14px;border-radius:12px;background:#F1F0F8;overflow-x:auto}
.aip-tabs button{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:6px 12px;border:0;border-radius:9px;background:transparent;color:#64748B;font:700 10.5px Inter,sans-serif;cursor:pointer;white-space:nowrap}
.aip-tabs button[aria-selected=true]{background:#fff;color:#5E42C5;box-shadow:0 2px 8px rgba(48,35,116,.1)}
.aip-anika-mark{display:grid;place-items:center;width:25px;height:25px;flex:0 0 25px;border-radius:9px;background:linear-gradient(145deg,#7455E8,#A076FF);color:#fff;font-size:14px}
.aip-prop .aip-anika{margin-top:0}
.aip-anika--lead{font-size:11px}
.aip .aip-h4{margin:14px 0 7px;font:700 11.5px/1.3 Sora,Inter,sans-serif;color:#1E293B;display:flex;align-items:center;gap:6px}
.aip-why{margin:0;padding-left:18px;list-style:decimal;color:#334155;font-size:10.5px;line-height:1.6}
.aip-why li{margin-bottom:3px}
.aip-dl{margin:0;display:grid;gap:7px}
.aip-dl div{display:grid;grid-template-columns:120px 1fr;gap:8px;font-size:10.5px}
.aip-dl dt{color:#64748B}
.aip-dl dd{margin:0;font-weight:650;color:#0A0F2C}
.aip-fit{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.aip-fit li{display:grid;grid-template-columns:74px 1fr;gap:8px;align-items:start;font-size:10.5px}
.aip-fit b{display:block}
.aip-fit small{display:block;color:#64748B;font-size:9.5px;margin-top:2px}
.aip-fit .aip-fit-note{color:#92400E}
.aip-fit-badge{display:inline-block;text-align:center;padding:3px 6px;border-radius:99px;font-size:9px;font-weight:800}
.aip-fit-badge--strong{background:#ECFDF5;color:#047857}
.aip-fit-badge--ok{background:#EFF6FF;color:#1D4ED8}
.aip-fit-badge--watch{background:#FFF7E6;color:#B45309}
.aip-pros{border-color:#C9EBD8;background:#F7FDF9}
.aip-cons{border-color:#F3DDB0;background:#FFFCF5}
.aip-qchip{padding:7px 11px;border:1px solid #DCD7FA;border-radius:99px;background:#fff;color:#5E42C5;font:650 10px Inter,sans-serif;cursor:pointer}
.aip-qchip--on{background:#7C3AED;border-color:#7C3AED;color:#fff}
.aip-linkbtn{margin-top:10px;padding:0;border:0;background:none;color:#64748B;font:600 9.5px Inter,sans-serif;text-decoration:underline;cursor:pointer}
@media(max-width:700px){.aip-dl div{grid-template-columns:1fr}}
@media(max-width:700px){.aip-cols{grid-template-columns:1fr}.aip-cmp th,.aip-cmp td{padding:7px}}
`;

export function useProposals() {
  const [state, setState] = useState<ProposalState>({ proposals: [] });
  useEffect(() => {
    setState(readProposals());
    return subscribeProposals(() => setState(readProposals()));
  }, []);
  return state;
}

const money = (n: number) => n.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${money(Math.abs(n))}`;

function Diff({ n, unit = "", invert = false }: { n: number; unit?: string; invert?: boolean }) {
  if (Math.round(n) === 0) return <small>No change</small>;
  const good = invert ? n > 0 : n < 0;
  return <small className={good ? "good" : "bad"}>{signed(n)}{unit}</small>;
}

export function ComparisonTable({ current, proposed, currentLabel = "Your current application" }: { current: LoanStructure; proposed: LoanStructure; currentLabel?: string }) {
  const c = compareStructures(current, proposed);
  const row = (label: string, a: ReactNode, b: ReactNode) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>{a}</td>
      <td>{b}</td>
    </tr>
  );
  const security = (s: LoanStructure) => (s.security === "secured" ? "Secured by the vehicle" : "Unsecured");
  const consolidated = (s: LoanStructure) => (s.consolidated.length ? s.consolidated.map((d) => `${d.label} ${money(d.balance)}`).join(", ") : "None");
  return (
    <table className="aip-cmp">
      <thead>
        <tr><th scope="col">&nbsp;</th><th scope="col">{currentLabel}</th><th scope="col">Proposed</th></tr>
      </thead>
      <tbody>
        {row("Lender and product", <>{current.lender}<small>{current.product}</small></>, <>{proposed.lender}<small>{proposed.product}</small></>)}
        {row("Loan type", security(current), security(proposed))}
        {row("Debts paid off", consolidated(current), consolidated(proposed))}
        {row("Amount financed", money(current.amountFinanced), <>{money(proposed.amountFinanced)}<Diff n={proposed.amountFinanced - current.amountFinanced} /></>)}
        {row("Interest rate", `${current.rate.toFixed(2)}% p.a.`, <>{proposed.rate.toFixed(2)}% p.a.<small>Comparison {proposed.comparisonRate.toFixed(2)}%</small></>)}
        {row("Term", `${current.termMonths} months`, <>{proposed.termMonths} months{c.termChange !== 0 && <small className={c.termChange > 0 ? "bad" : "good"}>{c.termChange > 0 ? "+" : ""}{c.termChange} months</small>}</>)}
        {row("Loan repayment incl. fees", `${fmt(c.current.loanMonthly)}/mo`, <>{fmt(c.proposed.loanMonthly)}/mo</>)}
        {row("All monthly debt repayments", <>{fmt(c.current.monthlyOutgoings)}/mo{c.current.remaining.length > 0 && <small>incl. {c.current.remaining.map((d) => d.label).join(", ")}</small>}</>, <>{fmt(c.proposed.monthlyOutgoings)}/mo<Diff n={c.monthlyChange} unit="/mo" /></>)}
        {row("Total you'll repay", <>{money(c.current.totalCost)}<small>loan plus other debts until cleared</small></>, <>{money(c.proposed.totalCost)}<Diff n={c.totalCostChange} /></>)}
        {row("Upfront fees", money(current.establishmentFee + current.ppsrFee), money(proposed.establishmentFee + proposed.ppsrFee))}
      </tbody>
    </table>
  );
}

function AcceptDialog({ proposal, base, onClose }: { proposal: Proposal; base: LoanStructure; onClose: () => void }) {
  const partner = APPLICANTS.filter((a) => !a.isYou);
  const extra = systemTradeOffs(base, proposal.proposed);
  const checks = [
    `I've read Anika's explanation and ${proposal.createdBy.name.split(" ")[0]}'s note, including the cons.`,
    `I agree to Lumio sending our application to ${proposal.proposed.lender}, which includes a credit enquiry on my file.`,
    ...(proposal.proposed.consolidated.length ? [`I understand ${proposal.proposed.consolidated.map((d) => d.label).join(" and ")} will be paid out at settlement and must be closed.`] : []),
    ...extra.map((t) => `I understand it ${t.charAt(0).toLowerCase()}${t.slice(1)}`),
    ...(proposal.proposed.security === "unsecured" ? ["I understand this loan isn't secured by the car, and the rate is higher than a secured car loan."] : []),
  ];
  const [ticked, setTicked] = useState<boolean[]>(checks.map(() => false));
  const all = ticked.every(Boolean);
  return (
    <div className="aip-modal-bg" onClick={onClose}>
      <section className="aip-modal" role="dialog" aria-modal="true" aria-labelledby="aip-accept-title" onClick={(e) => e.stopPropagation()}>
        <div className="aip-card-h"><h3 id="aip-accept-title">Accept this offer</h3><button type="button" className="aip-btn aip-btn--ghost" onClick={onClose} aria-label="Close"><i className="ti ti-x" aria-hidden="true" /></button></div>
        <p className="aip-help" style={{ margin: "0 0 10px", lineHeight: 1.5, color: "#475569" }}>
          Your loan changes to {proposal.proposed.lender} {proposal.proposed.product.toLowerCase()} at {proposal.proposed.rate.toFixed(2)}% p.a. over {proposal.proposed.termMonths} months. Nothing is signed yet: {proposal.proposed.lender} still has to assess and approve it.
        </p>
        <div style={{ display: "grid", gap: 7 }}>
          {checks.map((c, i) => (
            <label className="aip-check" key={c}>
              <input type="checkbox" checked={ticked[i]} onChange={() => setTicked(ticked.map((t, j) => (j === i ? !t : t)))} />
              <span>{c}</span>
            </label>
          ))}
        </div>
        {partner.length > 0 && (
          <div className="aip-warn" style={{ marginTop: 10 }}>
            <i className="ti ti-users" aria-hidden="true" />
            <span>This is a joint application. {partner.map((p) => p.firstName).join(" and ")} must also accept in their own dashboard before Lumio sends anything to {proposal.proposed.lender}. Until then you can go back to your original application.</span>
          </div>
        )}
        <div className="aip-actions">
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="aip-btn" disabled={!all} onClick={() => { acceptProposal(proposal.id); onClose(); }}>
            <i className="ti ti-circle-check" aria-hidden="true" /> Accept offer
          </button>
        </div>
      </section>
    </div>
  );
}

const DECLINE_REASONS = [
  "I'd rather stay with my original lender",
  "I want to keep the loan secured by the car",
  "I don't want to close my credit card",
  "The longer term or total cost doesn't suit me",
  "Other",
];

function DeclineDialog({ proposal, onClose }: { proposal: Proposal; onClose: () => void }) {
  const [reason, setReason] = useState(DECLINE_REASONS[0]);
  const [note, setNote] = useState("");
  return (
    <div className="aip-modal-bg" onClick={onClose}>
      <section className="aip-modal" role="dialog" aria-modal="true" aria-labelledby="aip-decline-title" onClick={(e) => e.stopPropagation()}>
        <div className="aip-card-h"><h3 id="aip-decline-title">Keep your current application</h3><button type="button" className="aip-btn aip-btn--ghost" onClick={onClose} aria-label="Close"><i className="ti ti-x" aria-hidden="true" /></button></div>
        <p className="aip-help" style={{ margin: "0 0 10px", lineHeight: 1.5, color: "#475569" }}>
          Your application stays with {ORIGINAL_STRUCTURE.lender} as it is. Telling {proposal.createdBy.name.split(" ")[0]} why helps them find better options for you. This is optional.
        </p>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 6 }}>
          <legend className="aip-help" style={{ fontWeight: 700, color: "#334155", marginBottom: 6 }}>Main reason</legend>
          {DECLINE_REASONS.map((r) => (
            <label className="aip-check" key={r}><input type="radio" name="aip-decline" checked={reason === r} onChange={() => setReason(r)} /><span>{r}</span></label>
          ))}
        </fieldset>
        <div className="aip-field" style={{ marginTop: 10 }}>
          <label htmlFor="aip-decline-note">Anything else? (optional)</label>
          <textarea id="aip-decline-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="aip-actions">
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onClose}>Back</button>
          <button type="button" className="aip-btn" onClick={() => { declineProposal(proposal.id, note.trim() ? `${reason}. ${note.trim()}` : reason); onClose(); }}>
            Keep current application
          </button>
        </div>
      </section>
    </div>
  );
}

/** Trade-offs the system states itself, so they never depend on the analyst remembering to write them. */
export function systemTradeOffs(base: LoanStructure, proposed: LoanStructure) {
  const c = compareStructures(base, proposed);
  const out: string[] = [];
  if (c.totalCostChange > 0) out.push(`Costs ${money(c.totalCostChange)} more in total than your current loan and debts combined.`);
  if (c.termChange > 0) out.push(`Takes ${c.termChange} months longer to pay off.`);
  if (c.monthlyChange > 0) out.push(`Monthly repayments go up by ${money(c.monthlyChange)}.`);
  return out;
}

const FIT_LABEL = { strong: "Strong fit", ok: "Fits", watch: "Watch" } as const;

function AnikaMark() {
  return <span className="aip-anika-mark" aria-hidden="true"><i className="ti ti-sparkles" /></span>;
}

/** Full explanation: Anika's take, side-by-side numbers, and the fine print. */
function LearnMoreDialog({ proposal, base, onClose, onAccept, onDecline }: { proposal: Proposal; base: LoanStructure; onClose: () => void; onAccept: () => void; onDecline: () => void }) {
  const [tab, setTab] = useState<"anika" | "compare" | "terms">("anika");
  const [asked, setAsked] = useState<number | null>(0);
  const ex = explainProposal(base, proposal);
  const facts = repaymentFacts(proposal.proposed);
  const first = proposal.createdBy.name.split(" ")[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="aip-modal-bg" onClick={onClose}>
      <section className="aip-modal aip-modal--wide" role="dialog" aria-modal="true" aria-labelledby="aip-learn-title" onClick={(e) => e.stopPropagation()}>
        <div className="aip-card-h">
          <div>
            <span className="aip-prop-kicker">Your new offer</span>
            <h3 id="aip-learn-title" style={{ marginTop: 3 }}>{proposal.headline}</h3>
          </div>
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onClose} aria-label="Close"><i className="ti ti-x" aria-hidden="true" /></button>
        </div>
        <div className="aip-tabs" role="tablist" aria-label="Offer details">
          {([["anika", "ti-sparkles", "Anika explains"], ["compare", "ti-columns", "Side by side"], ["terms", "ti-file-text", "Fine print"]] as const).map(([k, icon, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><i className={`ti ${icon}`} aria-hidden="true" />{label}</button>
          ))}
        </div>

        {tab === "anika" && (
          <div role="tabpanel">
            <div className="aip-anika aip-anika--lead"><AnikaMark /><span><strong>ANIKA · IN SHORT</strong>{ex.summary}</span></div>

            <h4 className="aip-h4">Why {first} chose this structure for you</h4>
            <ol className="aip-why">{ex.why.map((w) => <li key={w}>{w}</li>)}</ol>

            <div className="aip-cols">
              <div className="aip-card">
                <h4 className="aip-h4" style={{ marginTop: 0 }}>Your profile</h4>
                <dl className="aip-dl">{proposal.rationale.profile.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
              </div>
              <div className="aip-card">
                <h4 className="aip-h4" style={{ marginTop: 0 }}>How you fit {proposal.proposed.lender}</h4>
                <ul className="aip-fit">
                  {proposal.rationale.lenderFit.map((f) => (
                    <li key={f.criterion}>
                      <span className={`aip-fit-badge aip-fit-badge--${f.fit}`}>{FIT_LABEL[f.fit]}</span>
                      <span><b>{f.criterion}</b><small>{f.you} · lender: {f.lender}</small>{f.fit === "watch" && <small className="aip-fit-note">{f.note}</small>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="aip-cols">
              <div className="aip-card aip-pros"><h4 className="aip-h4" style={{ marginTop: 0 }}><i className="ti ti-thumb-up" aria-hidden="true" /> Pros</h4><ul className="aip-list">{ex.pros.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div className="aip-card aip-cons"><h4 className="aip-h4" style={{ marginTop: 0 }}><i className="ti ti-scale" aria-hidden="true" /> Cons</h4><ul className="aip-list">{ex.cons.map((x) => <li key={x}>{x}</li>)}</ul></div>
            </div>

            {ex.keepCurrentIf.length > 0 && (
              <div className="aip-card" style={{ marginTop: 10 }}>
                <h4 className="aip-h4" style={{ marginTop: 0 }}>Your current application may suit you better if…</h4>
                <ul className="aip-list">{ex.keepCurrentIf.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            )}

            <h4 className="aip-h4">Ask Anika</h4>
            <div className="aip-chips" role="list">
              {ex.questions.map((q, i) => (
                <button key={q.q} type="button" role="listitem" className={`aip-qchip ${asked === i ? "aip-qchip--on" : ""}`} aria-pressed={asked === i} onClick={() => setAsked(asked === i ? null : i)}>{q.q}</button>
              ))}
            </div>
            {asked !== null && ex.questions[asked] && (
              <div className="aip-anika" aria-live="polite"><AnikaMark /><span><strong>ANIKA</strong>{ex.questions[asked].a}</span></div>
            )}
            <p className="aip-help" style={{ marginTop: 10, lineHeight: 1.5 }}>Anika explains the figures {first} prepared; it doesn't make the decision. All numbers are estimates until {proposal.proposed.lender} approves the loan.</p>
          </div>
        )}

        {tab === "compare" && (
          <div role="tabpanel">
            <ComparisonTable current={base} proposed={proposal.proposed} />
            <div className="aip-quote"><b>{first}'s note to you</b>{proposal.explanation}</div>
          </div>
        )}

        {tab === "terms" && (
          <div role="tabpanel">
            <div className="aip-cols" style={{ marginTop: 0 }}>
              <div className="aip-card">
                <h4 className="aip-h4" style={{ marginTop: 0 }}>Repayments</h4>
                <div className="aip-rows">
                  <span>Amount financed</span><b>{money(proposal.proposed.amountFinanced)}</b>
                  <span>Monthly repayment</span><b>{money(facts.monthly)}</b>
                  <span>Term</span><b>{proposal.proposed.termMonths} months</b>
                  <span>Total interest</span><b>{money(facts.totalInterest)}</b>
                  <span>Total fees</span><b>{money(facts.totalFees)}</b>
                </div>
              </div>
              <div className="aip-card">
                <h4 className="aip-h4" style={{ marginTop: 0 }}>Conditions</h4>
                <ul className="aip-list">{proposal.conditions.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </div>
            <div className="aip-card" style={{ marginTop: 10 }}>
              <h4 className="aip-h4" style={{ marginTop: 0 }}>If you accept</h4>
              <ol className="aip-steps">
                {APPLICANTS.some((a) => !a.isYou) && <li>{APPLICANTS.filter((a) => !a.isYou).map((a) => a.firstName).join(" and ")} accepts in their own Lumio dashboard.</li>}
                <li>Lumio sends you a revised credit proposal to sign, then submits your application to {proposal.proposed.lender} instead of {base.lender}.</li>
                <li>{proposal.proposed.lender} assesses and decides. The final rate and fees come from their approval.</li>
              </ol>
              <p className="aip-help" style={{ margin: "8px 0 0" }}>Offer open until {formatDateTime(proposal.validUntil)}. If you do nothing, your application continues with {base.lender}.</p>
            </div>
          </div>
        )}

        <div className="aip-actions">
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onDecline}>Keep current application</button>
          <button type="button" className="aip-btn" onClick={onAccept}><i className="ti ti-circle-check" aria-hidden="true" />Accept offer</button>
        </div>
      </section>
    </div>
  );
}

/** The new-offer banner on the member's application. */
export function ProposalCenter() {
  const state = useProposals();
  const open = openProposal(state);
  const pending = state.proposals.find((p) => p.status === "accepted_by_you");
  const [dialog, setDialog] = useState<"learn" | "accept" | "decline" | null>(null);
  const base = effectiveStructure(state).structure;
  const past = state.proposals.filter((p) => p !== open).slice().reverse();

  useEffect(() => {
    if (dialog === "learn" && open) markViewed(open.id);
  }, [dialog, open]);

  return (
    <>
      {open && (() => {
        const c = compareStructures(base, open.proposed);
        const ex = explainProposal(base, open);
        const first = open.createdBy.name.split(" ")[0];
        return (
          <section className="aip-prop" aria-labelledby="aip-prop-title">
            <div className="aip-prop-top">
              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="aip-prop-kicker"><b>{open.status === "sent" ? "New offer" : "Offer"}</b> from {open.createdBy.name}, your {open.createdBy.role.toLowerCase().includes("broker") ? "broker" : "analyst"}</span>
                <h3 id="aip-prop-title">{open.headline}</h3>
                <div className="aip-prop-from">Sent {formatDateTime(open.createdAt)} · Open until {formatDateTime(open.validUntil)}</div>
                <div className="aip-delta">
                  <span className={c.monthlyChange < 0 ? "good" : "bad"}><i className="ti ti-calendar-dollar" aria-hidden="true" />{signed(c.monthlyChange)}/mo debt repayments</span>
                  <span className={c.totalCostChange < 0 ? "good" : "bad"}><i className="ti ti-sum" aria-hidden="true" />{signed(c.totalCostChange)} total cost</span>
                  {c.lenderChanged && <span><i className="ti ti-building-bank" aria-hidden="true" />{open.proposed.lender}</span>}
                  {c.securityChanged && <span><i className="ti ti-lock-open" aria-hidden="true" />{open.proposed.security === "unsecured" ? "Unsecured" : "Secured"}</span>}
                  {c.consolidates && <span><i className="ti ti-arrows-join" aria-hidden="true" />Pays off your {open.proposed.consolidated.map((d) => d.lender).join(", ")} card</span>}
                </div>
              </div>
            </div>
            <div className="aip-prop-body">
              <div className="aip-anika"><AnikaMark /><span><strong>ANIKA · WHAT THIS MEANS FOR YOU</strong>{ex.summary} {ex.cons.length > 0 && `Tap Learn more to see why ${first} chose it and what to weigh up.`}</span></div>
              <div className="aip-actions">
                <button type="button" className="aip-btn aip-btn--ghost" onClick={() => setDialog("decline")}>Keep current application</button>
                <button type="button" className="aip-btn aip-btn--ghost" onClick={() => setDialog("learn")}><i className="ti ti-info-circle" aria-hidden="true" />Learn more</button>
                <button type="button" className="aip-btn" onClick={() => setDialog("accept")}><i className="ti ti-circle-check" aria-hidden="true" />Accept offer</button>
              </div>
            </div>
            {dialog === "learn" && <LearnMoreDialog proposal={open} base={base} onClose={() => setDialog(null)} onAccept={() => setDialog("accept")} onDecline={() => setDialog("decline")} />}
            {dialog === "accept" && <AcceptDialog proposal={open} base={base} onClose={() => setDialog(null)} />}
            {dialog === "decline" && <DeclineDialog proposal={open} onClose={() => setDialog(null)} />}
          </section>
        );
      })()}

      {pending && (
        <div className="aip-warn" style={{ marginTop: 14, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ display: "flex", gap: 7 }}>
            <i className="ti ti-users" aria-hidden="true" />
            <span>You accepted the {pending.proposed.lender} offer and your loan summary now shows it. {APPLICANTS.filter((a) => !a.isYou).map((a) => a.firstName).join(" and ")} also needs to accept before Lumio submits it.</span>
          </span>
          <button type="button" className="aip-btn aip-btn--ghost" onClick={() => revertAcceptance(pending.id)}>Go back to original</button>
        </div>
      )}

      {past.length > 0 && (
        <details className="aip-hist">
          <summary>Offer history ({past.length})</summary>
          {past.map((p) => (
            <div className="aip-hist-item" key={p.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <b>{p.headline}</b>
                <span className={`aip-pill ${p.status === "accepted" || p.status === "accepted_by_you" ? "aip-pill--ok" : ""}`} style={{ padding: "3px 8px", fontSize: 9 }}>{STATUS_LABEL[p.status]}</span>
              </div>
              <ol>{p.events.map((e) => <li key={e.at + e.action}>{formatDateTime(e.at)} · {e.actor}: {e.action}{e.note ? ` (${e.note})` : ""}</li>)}</ol>
            </div>
          ))}
          {!open && !pending && (
            <button type="button" className="aip-linkbtn" onClick={() => resetProposals()}>Restore the example offer (preview only)</button>
          )}
        </details>
      )}
    </>
  );
}

/** Loan summary rendered from whichever structure is now in force. */
export function LoanSummary({ actions }: { actions?: ReactNode }) {
  const state = useProposals();
  const { structure: s, source } = effectiveStructure(state);
  const pos = position(s);
  const orig = position(ORIGINAL_STRUCTURE);
  const revised = Boolean(source);
  return (
    <section className="aip-card" aria-labelledby="aip-loan-title">
      <div className="aip-card-h">
        <h3 id="aip-loan-title">Loan summary {revised && <span className="aip-revised"><i className="ti ti-refresh" aria-hidden="true" />Revised</span>}</h3>
        <span>{revised ? (source!.status === "accepted" ? "Accepted by all applicants" : "Pending co-applicant") : "Indicative, before lender approval"}</span>
      </div>
      <div className="aip-repay">
        <div>
          <strong>{fmt(s.monthlyRepayment)}</strong>
          <small>per month for {s.termMonths} months{s.monthlyAccountFee ? `, plus ${fmt(s.monthlyAccountFee)} account fee` : ""}</small>
        </div>
        <em>{s.rate.toFixed(2)}% p.a. fixed</em>
      </div>
      <div className="aip-rows">
        <span>Vehicle price (drive-away)</span><b>{fmt(s.vehiclePrice)}</b>
        <span>Less deposit</span><b>{fmt(-s.deposit)}</b>
        {s.consolidated.map((d) => [<span key={d.id + "l"}>Pays off {d.label}</span>, <b key={d.id + "v"}>{fmt(d.balance)}</b>])}
        <span>Establishment fee (financed)</span><b>{fmt(s.establishmentFee)}</b>
        {s.ppsrFee > 0 && <><span>PPSR registration (financed)</span><b>${s.ppsrFee.toFixed(2)}</b></>}
        <span className="aip-total">Amount financed</span><b className="aip-total">{s.amountFinanced.toLocaleString("en-AU", { style: "currency", currency: "AUD" })}</b>
        <span>Loan type</span><b>{s.security === "secured" ? "Secured by vehicle" : "Unsecured"}</b>
        <span>Comparison rate (example)*</span><b>{s.comparisonRate.toFixed(2)}% p.a.</b>
        <span>Total of repayments</span><b>{fmt(pos.loanTotal)}</b>
      </div>
      <div className="aip-outgo">
        <span>All monthly debt repayments{pos.remaining.length ? ` (incl. ${pos.remaining.map((d) => d.label).join(", ")})` : ""}</span>
        <b>{fmt(pos.monthlyOutgoings)}{revised && pos.monthlyOutgoings !== orig.monthlyOutgoings ? <span style={{ color: pos.monthlyOutgoings < orig.monthlyOutgoings ? "#047857" : "#B91C1C", fontWeight: 700 }}> (was {fmt(orig.monthlyOutgoings)})</span> : null}</b>
      </div>
      <div className="aip-lender">
        <div className="aip-lender-l">
          <span className="aip-logo" aria-hidden="true" style={{ background: s.colour }}>{s.mark}</span>
          <span><b style={{ display: "block", fontSize: 10.5 }}>{s.lender}</b><small style={{ color: "#64748B", fontSize: 9.5 }}>{s.product}{!revised ? ` · ${APPLICATION.lender.approvalLikelihood}% match` : ` · was ${ORIGINAL_STRUCTURE.lender}`}</small></span>
        </div>
      </div>
      {actions}
      <p className="aip-help" style={{ margin: "10px 0 0", lineHeight: 1.45 }}>*Comparison rate example only, based on a $30,000 loan over 5 years. Final rate, fees and repayment come from the lender's approval.</p>
    </section>
  );
}
