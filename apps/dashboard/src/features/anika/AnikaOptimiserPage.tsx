import { assetUrl } from "@/shared/lib/assetUrl";
import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  CreditCard,
  FileSearch,
  Headset,
  Info,
  Landmark,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WalletCards,
  X,
} from "lucide-react";
import AnikaMark from "@/assets/logo/AnikaLogo.webp";
import { ANIKA_OPPS } from "@/features/anika/constants";
import { AnikaOpportunity } from "@/features/anika/types";
import { PageKey } from "@/navigation/pageMap";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";
import { fmt } from "@/shared/lib/format";
import { ModalShell } from "@/shared/ui/ModalShell";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";

interface AnikaOptimiserPageProps {
  navigate: (page: PageKey) => void;
}

const monthlySavings = ANIKA_OPPS.reduce(
  (total, opportunity) => total + Number(opportunity.saving.replace(/[^0-9]/g, "")),
  0,
);
const annualSavings = monthlySavings * 12;

function AnikaMotionMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`anika-motion-mark${small ? " anika-motion-mark-small" : ""}`} aria-label="Anika AI">
      <span className="anika-motion-ring anika-motion-ring-one" />
      <span className="anika-motion-ring anika-motion-ring-two" />
      <img src={assetUrl(AnikaMark)} alt="" />
    </span>
  );
}

function Header({
  onRun,
  running,
  lastRun,
}: {
  onRun: () => void;
  running: boolean;
  lastRun: string;
}) {
  return (
    <section className="ao-hero">
      <div className="ao-hero-glow" />
      <div className="ao-hero-main">
        <div className="ao-brand-line">
          <AnikaMotionMark />
          <div>
            <div className="ao-eyebrow">ANIKA AI · LIABILITY OPTIMISER</div>
            <h1>Your loans, compared with care.</h1>
            <p>Anika has compared your current repayments with participating lender options. Review the figures, choose what you want to explore, and decide when to take the next step.</p>
          </div>
        </div>
        <button type="button" className="ao-run-button" onClick={onRun} disabled={running}>
          <RefreshCw size={15} className={running ? "ao-spin" : ""} />
          {running ? "Comparing offers…" : "Run full comparison"}
          <ArrowRight size={15} />
        </button>
      </div>
      <div className="ao-hero-meta">
        <span><BadgeCheck size={13} /> 18 panel lenders checked</span>
        <span><Clock3 size={13} /> {lastRun}</span>
        <span className="ao-demo-chip"><Info size={12} /> Indicative matches</span>
      </div>
    </section>
  );
}

function StartApplicationModal({
  opportunity,
  onClose,
  onContinue,
}: {
  opportunity: AnikaOpportunity;
  onClose: () => void;
  onContinue: () => void;
}) {
  const [phase, setPhase] = useState<"offer" | "details" | "ready">("offer");
  const [consent, setConsent] = useState(false);
  return (
    <ModalShell onClose={onClose} zIndex={300} style={{ maxWidth: 460, width: "100%", padding: 24 }}>
      {phase === "ready" ? <div className="ao-modal-success">
        <span className="ao-success-icon"><CheckCircle2 size={28} /></span>
        <div className="ao-modal-eyebrow">APPLICATION PATH · PREVIEW</div>
        <h2>Your application setup is ready.</h2>
        <p>Your profile and {opportunity.lender} match are ready to carry into the secure application journey. This preview doesn’t save or submit an application.</p>
        <div className="ao-next-step"><Check size={15} /><span>In the live app, you would review disclosures and fees, confirm details, then choose whether to submit to the lender.</span></div>
        <div className="ao-modal-actions"><OutlineButton onClick={onClose} style={{ flex: 1, justifyContent: "center", minHeight: 40 }}>Back to matches</OutlineButton><PrimaryButton onClick={onContinue} style={{ flex: 1.2, justifyContent: "center", minHeight: 40 }}>Talk to Lumio <MessageCircle size={14} /></PrimaryButton></div>
      </div> : phase === "details" ? <>
        <div className="ao-modal-head"><span className="ao-modal-icon"><CheckCircle2 size={19} /></span><button className="ao-modal-close" type="button" aria-label="Close" onClick={onClose}><X size={17} /></button></div>
        <div className="ao-modal-eyebrow">STEP 2 OF 2 · CHECK YOUR DETAILS</div>
        <h2 className="ao-modal-title">Ready to begin?</h2>
        <p className="ao-modal-copy">Your account details and this lender match would be prefilled in the live application.</p>
        <div className="ao-prefill-card"><div><span>Applicant</span><strong>Moses Okafor</strong></div><div><span>Email</span><strong>m.okafor@email.com</strong></div><div><span>Loan match</span><strong>{opportunity.lender} · {opportunity.newRate}</strong></div></div>
        <label className="ao-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I understand this is an estimate. I’ll review Lumio’s disclosures and give consent before any lender submission or credit check.</span></label>
        <div className="ao-modal-actions"><OutlineButton onClick={() => setPhase("offer")} style={{ flex: 1, justifyContent: "center", minHeight: 40 }}>Back</OutlineButton><PrimaryButton disabled={!consent} onClick={() => setPhase("ready")} style={{ flex: 1.5, justifyContent: "center", minHeight: 40, opacity: consent ? 1 : .55 }}>Start application setup <ArrowRight size={15} /></PrimaryButton></div>
        <div className="ao-demo-note">Demo only. Your details are not sent or saved by this preview.</div>
      </> : <>
        <div className="ao-modal-head"><span className="ao-modal-icon"><WalletCards size={19} /></span><button className="ao-modal-close" type="button" aria-label="Close" onClick={onClose}><X size={17} /></button></div>
        <div className="ao-modal-eyebrow">START FROM YOUR MATCH</div>
        <h2 className="ao-modal-title">Start your application</h2>
        <p className="ao-modal-copy">We’ll carry the selected lender match and repayment estimate into your {opportunity.type.toLowerCase()} application.</p>
        <div className="ao-selected-offer"><div><span>Selected lender</span><strong>{opportunity.lender}</strong></div><div><span>Estimated repayment</span><strong>{opportunity.newRepay}</strong></div><div><span>Profile fit</span><strong>{opportunity.prob}%</strong></div></div>
        <div className="ao-modal-note"><ShieldCheck size={15} /><span>You’ll review the application details and disclosures before any credit check or lender submission.</span></div>
        <div className="ao-modal-actions"><OutlineButton onClick={onClose} style={{ flex: 1, justifyContent: "center", minHeight: 40 }}>Not now</OutlineButton><PrimaryButton onClick={() => setPhase("details")} style={{ flex: 1.5, justifyContent: "center", minHeight: 40 }}>Continue <ArrowRight size={15} /></PrimaryButton></div>
        <div className="ao-demo-note">Prototype action only. No application is submitted from this preview.</div>
      </>}
    </ModalShell>
  );
}

function ContactLumioModal({ onClose }: { onClose: () => void }) {
  const [contact, setContact] = useState("Call me");
  const [time, setTime] = useState("Any time");
  const [requested, setRequested] = useState(false);
  return <ModalShell onClose={onClose} zIndex={300} style={{ maxWidth: 440, width: "100%", padding: 24 }}>
    {requested ? <div className="ao-modal-success"><span className="ao-success-icon"><CheckCircle2 size={28} /></span><div className="ao-modal-eyebrow">REQUEST · PREVIEW</div><h2>We’ve noted your callback preference.</h2><p>This demo doesn’t send a live request. In the live dashboard, a Lumio team member would follow up about your refinance options.</p><PrimaryButton onClick={onClose} style={{ width: "100%", justifyContent: "center", minHeight: 42, marginTop: 16 }}>Done</PrimaryButton></div> : <>
      <div className="ao-modal-head"><span className="ao-modal-icon"><Headset size={19} /></span><button className="ao-modal-close" type="button" aria-label="Close" onClick={onClose}><X size={17} /></button></div>
      <div className="ao-modal-eyebrow">TALK IT THROUGH</div><h2 className="ao-modal-title">Talk to a Lumio team member</h2><p className="ao-modal-copy">Ask us to explain the comparison, costs or next steps. Choose how you’d like us to contact you.</p>
      <label className="ao-form-label" htmlFor="ao-contact-method">Preferred contact</label><select id="ao-contact-method" value={contact} onChange={(event) => setContact(event.target.value)} className="ao-select"><option>Call me</option><option>Message me</option><option>Email me</option></select>
      <label className="ao-form-label" htmlFor="ao-contact-time">Best time</label><select id="ao-contact-time" value={time} onChange={(event) => setTime(event.target.value)} className="ao-select"><option>Any time</option><option>Morning, 9 am to 12 pm</option><option>Afternoon, 12 pm to 5 pm</option></select>
      <div className="ao-modal-note"><MessageCircle size={15} /><span>Your preference: {contact.toLowerCase()}, {time.toLowerCase()}.</span></div>
      <PrimaryButton onClick={() => setRequested(true)} style={{ width: "100%", justifyContent: "center", minHeight: 42, marginTop: 14 }}>Request a conversation <ArrowRight size={15} /></PrimaryButton>
      <div className="ao-demo-note">Preview only. Your request won’t be sent until the dashboard is connected to Lumio support.</div>
    </>}
  </ModalShell>;
}

function SelectedApplicationsModal({
  opportunities,
  onClose,
}: {
  opportunities: AnikaOpportunity[];
  onClose: () => void;
}) {
  const [consent, setConsent] = useState(false);
  const [ready, setReady] = useState(false);
  const total = opportunities.reduce((sum, opportunity) => sum + Number(opportunity.saving.replace(/[^0-9]/g, "")), 0);
  return <ModalShell onClose={onClose} zIndex={300} style={{ maxWidth: 560, width: "100%", padding: 23, maxHeight: "90dvh", overflowY: "auto" }}>
    {ready ? <div className="ao-modal-success"><span className="ao-success-icon"><CheckCircle2 size={28} /></span><div className="ao-modal-eyebrow">APPLICATION SETUP · PREVIEW</div><h2>Your selected loans are ready to review.</h2><p>The live dashboard would create an application journey for each selected liability and carry across the lender match and repayment estimate.</p><div className="ao-next-step"><Info size={15} /><span>No application has been submitted. You would review each application, costs and disclosures before deciding whether to proceed.</span></div><PrimaryButton onClick={onClose} style={{ width: "100%", justifyContent: "center", minHeight: 42, marginTop: 15 }}>Back to opportunities</PrimaryButton></div> : <>
      <div className="ao-modal-head"><span className="ao-modal-icon"><WalletCards size={19} /></span><button className="ao-modal-close" type="button" aria-label="Close" onClick={onClose}><X size={17} /></button></div>
      <div className="ao-modal-eyebrow">REVIEW SELECTED LOANS</div><h2 className="ao-modal-title">Start applications for {opportunities.length} {opportunities.length === 1 ? "loan" : "loans"}</h2><p className="ao-modal-copy">Anika will prepare a separate application path for each loan. You can review the lender, repayments and costs before anything is submitted.</p>
      <div className="ao-batch-list">{opportunities.map((opportunity) => <div key={opportunity.type}><span><strong>{opportunity.type}</strong><small>{opportunity.lender} · {opportunity.newRate} p.a.</small></span><b>{opportunity.saving}</b></div>)}</div>
      <div className="ao-batch-total"><span>Combined estimated reduction</span><strong>${total} per month</strong><small>Indicative estimate before fees and eligibility checks</small></div>
      <label className="ao-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I understand these are estimates. I’ll review the application details and disclosures before any credit check or lender submission.</span></label>
      <div className="ao-modal-actions"><OutlineButton onClick={onClose} style={{ flex: 1, justifyContent: "center", minHeight: 40 }}>Keep comparing</OutlineButton><PrimaryButton disabled={!consent} onClick={() => setReady(true)} style={{ flex: 1.5, justifyContent: "center", minHeight: 40, opacity: consent ? 1 : .55 }}>Prepare selected applications <ArrowRight size={15} /></PrimaryButton></div>
      <div className="ao-demo-note">Preview only. These applications are not submitted or saved.</div>
    </>}
  </ModalShell>;
}

function FullComparisonModal({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (opportunity: AnikaOpportunity) => void;
}) {
  return <ModalShell onClose={onClose} zIndex={300} style={{ maxWidth: 860, width: "100%", padding: 24, maxHeight: "90dvh", overflowY: "auto" }}>
    <div className="ao-modal-head"><div className="ao-full-modal-brand"><AnikaMotionMark small /><div><div className="ao-modal-eyebrow">FULL PANEL COMPARISON</div><h2 className="ao-modal-title">Three ways to lower repayments</h2></div></div><button className="ao-modal-close" type="button" aria-label="Close comparison" onClick={onClose}><X size={17} /></button></div>
    <p className="ao-modal-copy">Anika compared each current liability with the closest matching offer in Lumio’s lender panel. Review one match at a time before starting an application.</p>
    <div className="ao-full-total"><div><span>Combined estimated reduction</span><strong>${monthlySavings}<small> / month</small></strong></div><div><span>Annualised estimate</span><strong>${annualSavings.toLocaleString("en-AU")}</strong></div><p>Illustrative only. This assumes all matches are eligible, accepted and completed. Fees, loan terms and final repayments can change after assessment.</p></div>
    <div className="ao-table-wrap"><table className="ao-comparison-table"><thead><tr><th>Current liability</th><th>Current</th><th>Lumio panel match</th><th>Estimated reduction</th><th></th></tr></thead><tbody>
      {ANIKA_OPPS.map((opportunity, index) => <tr key={opportunity.type}><td><strong>{opportunity.type}</strong><span>{opportunity.subtitle.split("·")[0].trim()}</span></td><td><strong>{opportunity.oldRepay}</strong><span>{index === 0 ? "7.49%" : index === 1 ? "20.49%" : "6.74%"} p.a.</span></td><td><strong>{opportunity.lender}</strong><span>{opportunity.newRate} p.a. · {opportunity.newRepay}</span></td><td className="ao-table-saving"><strong>{opportunity.saving}</strong><span>{opportunity.annualSaving}/yr</span></td><td><button type="button" className="ao-table-apply" onClick={() => onApply(opportunity)}>Choose <ArrowRight size={13} /></button></td></tr>)}
    </tbody></table></div>
    <div className="ao-modal-note"><Info size={15} /><span>Profile-fit indicators are not lender approval probabilities. We’ll confirm real eligibility, fees and repayments in a full assessment.</span></div>
    <div className="ao-full-footer"><OutlineButton onClick={onClose} style={{ justifyContent: "center" }}>Close comparison</OutlineButton><span><ShieldCheck size={14} /> Your credit file isn’t checked by viewing this comparison.</span></div>
  </ModalShell>;
}

export default function AnikaOptimiserPage({ navigate }: AnikaOptimiserPageProps) {
  const { isMobile } = useViewport();
  const [applyOpp, setApplyOpp] = useState<AnikaOpportunity | null>(null);
  const [compareOpp, setCompareOpp] = useState<AnikaOpportunity | null>(null);
  const [showFullCompare, setShowFullCompare] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [showBatchStart, setShowBatchStart] = useState(false);
  const [selectedOpportunities, setSelectedOpportunities] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState("Checked today");

  const runComparison = () => {
    if (running) return;
    setRunning(true);
    window.setTimeout(() => {
      setRunning(false);
      setLastRun("Just refreshed · demo data");
    }, 950);
  };
  const selectedMatches = ANIKA_OPPS.filter((opportunity) => selectedOpportunities.includes(opportunity.type));
  const selectedMonthlySavings = selectedMatches.reduce((total, opportunity) => total + Number(opportunity.saving.replace(/[^0-9]/g, "")), 0);
  const toggleOpportunity = (type: string) => setSelectedOpportunities((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type]);

  return <div className="anika-optimiser-page">
    <style>{`
      .anika-optimiser-page { color:${C.t1}; padding-bottom:8px; }
      .ao-hero { position:relative; overflow:hidden; border-radius:22px; padding:21px 22px 16px; color:#fff; background:linear-gradient(117deg,#0B1232 0%,#191946 44%,#4D259E 100%); box-shadow:0 16px 36px rgba(30,20,80,.17); margin-bottom:15px; }
      .ao-hero-glow { position:absolute; width:330px; height:330px; border-radius:50%; right:-70px; top:-230px; background:radial-gradient(circle,rgba(191,165,255,.32),transparent 68%); pointer-events:none; }
      .ao-hero-main { position:relative; z-index:1; display:flex; align-items:center; justify-content:space-between; gap:16px; }
      .ao-brand-line { display:flex; align-items:center; gap:14px; min-width:0; }
      .ao-eyebrow { font-size:9px; font-weight:800; color:#D2C2FF; letter-spacing:.12em; margin-bottom:5px; }
      .ao-hero h1 { margin:0; font:800 21px/1.2 'Sora',sans-serif; letter-spacing:-.035em; color:#fff; }
      .ao-hero p { color:rgba(255,255,255,.72); font-size:10px; line-height:1.5; margin:5px 0 0; }
      .anika-motion-mark { position:relative; display:grid; place-items:center; width:56px; height:56px; flex-shrink:0; border-radius:18px; background:rgba(255,255,255,.11); border:1px solid rgba(255,255,255,.21); box-shadow:inset 0 1px rgba(255,255,255,.22),0 8px 22px rgba(8,6,34,.2); }
      .anika-motion-mark img { width:36px; height:36px; object-fit:contain; position:relative; z-index:2; animation:anikaFloat 3.2s ease-in-out infinite; }
      .anika-motion-mark-small { width:30px; height:30px; border-radius:10px; background:#fff; border:1px solid #E8E0FB; box-shadow:none; }
      .anika-motion-mark-small img { width:20px; height:20px; }
      .anika-motion-ring { position:absolute; inset:4px; border:1px solid rgba(211,190,255,.58); border-radius:15px; animation:anikaPulse 2.8s ease-out infinite; }
      .anika-motion-ring-two { inset:0; border-radius:18px; animation-delay:1.4s; }
      .anika-motion-mark-small .anika-motion-ring { inset:2px; border-radius:9px; border-color:rgba(124,58,237,.3); }
      .anika-motion-mark-small .anika-motion-ring-two { inset:0; border-radius:10px; }
      @keyframes anikaPulse { 0%{transform:scale(.88);opacity:.7} 75%,100%{transform:scale(1.18);opacity:0} }
      @keyframes anikaFloat { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-2px)} }
      @keyframes aoSpin { to{transform:rotate(360deg)} }
      .ao-spin { animation:aoSpin .8s linear infinite; }
      @media(prefers-reduced-motion:reduce) { .anika-motion-ring,.anika-motion-mark img,.ao-spin { animation:none!important; } }
      .ao-run-button { border:1px solid rgba(255,255,255,.26); border-radius:12px; background:#fff; color:#3A1C86; box-shadow:0 5px 15px rgba(5,4,25,.18); display:flex; align-items:center; justify-content:center; gap:9px; min-height:42px; padding:0 13px; font-family:inherit; font-weight:750; font-size:10px; cursor:pointer; white-space:nowrap; flex-shrink:0; }
      .ao-run-button:hover { background:#F4F0FF; transform:translateY(-1px); }
      .ao-run-button:disabled { opacity:.8; cursor:wait; }
      .ao-hero-meta { display:flex; align-items:center; gap:15px; margin:13px 0 12px 70px; position:relative; z-index:1; color:rgba(255,255,255,.73); font-size:9px; flex-wrap:wrap; }
      .ao-hero-meta span { display:inline-flex; align-items:center; gap:5px; }
      .ao-demo-chip { color:#EEE8FF!important; }
      .ao-summary-grid { position:relative; z-index:1; display:grid; grid-template-columns:1.35fr repeat(3,minmax(0,1fr)); gap:8px; }
      .ao-summary-lead,.ao-summary-stat { min-width:0; border:1px solid rgba(255,255,255,.17); border-radius:14px; background:rgba(255,255,255,.09); padding:11px 12px; backdrop-filter:blur(10px); }
      .ao-summary-lead { background:linear-gradient(105deg,rgba(255,255,255,.17),rgba(255,255,255,.09)); }
      .ao-summary-label,.ao-summary-stat span { display:block; color:rgba(255,255,255,.73); font-size:9px; font-weight:650; }
      .ao-summary-lead strong { display:block; margin-top:3px; font:800 24px/1.1 'Sora',sans-serif; letter-spacing:-.04em; color:#fff; }
      .ao-summary-lead strong small { font:600 10px Inter,sans-serif; letter-spacing:0; color:#D6C8FF; }
      .ao-summary-foot,.ao-summary-stat small { display:block; color:rgba(255,255,255,.62); font-size:8px; line-height:1.4; margin-top:4px; }
      .ao-summary-stat strong { display:block; color:#fff; font:800 16px 'Sora',sans-serif; margin-top:7px; }
      .ao-hero-footnote { position:relative; z-index:1; color:rgba(255,255,255,.53); font-size:8px; margin-top:9px; }
      .ao-section-head { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; margin:17px 2px 9px; }
      .ao-section-head h2 { margin:0; font:750 14px 'Sora',sans-serif; letter-spacing:-.02em; }
      .ao-section-head p { margin:3px 0 0; color:${C.t3}; font-size:9px; }
      .ao-contact-link { border:0; padding:4px 0; color:${C.rp}; background:transparent; font-family:inherit; font-weight:700; font-size:9px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; white-space:nowrap; }
      .ao-contact-link:hover { color:#4C1D95; text-decoration:underline; }
      .ao-opportunity { border:1px solid ${C.border}; border-radius:17px; padding:14px 15px 13px; margin-bottom:10px; background:#fff; box-shadow:0 5px 20px rgba(15,23,42,.035); transition:box-shadow .18s,border-color .18s,transform .18s; }
      .ao-opportunity:hover { border-color:#D4C5FF; box-shadow:0 10px 26px rgba(91,33,182,.08); transform:translateY(-1px); }
      .ao-opportunity-featured { border-color:#C8B7FB; background:linear-gradient(135deg,#FCFAFF,#fff 55%); box-shadow:0 8px 25px rgba(91,33,182,.07); }
      .ao-opportunity-head { display:flex; justify-content:space-between; align-items:center; gap:12px; }
      .ao-op-title-wrap { display:flex; gap:10px; align-items:center; min-width:0; }
      .ao-loan-icon { display:grid; place-items:center; width:39px; height:39px; flex-shrink:0; border-radius:13px; color:#2563EB; background:#EFF6FF; border:1px solid #DBEAFE; }
      .ao-loan-icon-featured { color:#7C3AED; background:#F3E8FF; border-color:#E9D5FF; }
      .ao-op-title-block { min-width:0; }
      .ao-kicker-row { display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:2px; }
      .ao-best-label { color:#6D28D9; background:#F1EAFE; border-radius:99px; padding:3px 7px; font-size:8px; font-weight:800; letter-spacing:.06em; display:inline-flex; align-items:center; gap:4px; }
      .ao-fit-label { color:${C.t4}; font-size:8px; font-weight:700; }
      .ao-op-title-block h2 { margin:0; font:750 12px/1.35 'Sora',sans-serif; }
      .ao-op-title-block p { margin:2px 0 0; color:${C.t3}; font-size:9px; line-height:1.45; }
      .ao-match-lender { flex-shrink:0; min-width:128px; text-align:right; border-left:1px solid ${C.border}; padding-left:13px; }
      .ao-match-lender span { display:block; color:${C.t4}; font-size:8px; }
      .ao-match-lender strong { display:block; color:${C.t1}; font-size:10px; margin-top:3px; }
      .ao-explainer { display:flex; align-items:flex-start; gap:8px; margin:11px 0 10px; padding:8px 9px; background:#F8F6FF; border:1px solid #EEE8FC; border-radius:12px; }
      .ao-explainer-label { display:block; color:#6D28D9; font-size:8px; font-weight:800; letter-spacing:.05em; text-transform:uppercase; margin:0 0 3px; }
      .ao-explainer p { color:${C.t2}; font-size:9px; line-height:1.5; margin:0; }
      .ao-comparison-strip { display:grid; grid-template-columns:minmax(0,1fr) 28px minmax(0,1fr) minmax(116px,.52fr); gap:7px; align-items:stretch; }
      .ao-current-offer,.ao-new-offer,.ao-saving-callout { border-radius:12px; padding:9px 10px; min-width:0; }
      .ao-current-offer { background:#F8FAFC; border:1px solid #E8EDF3; }
      .ao-new-offer { background:#F7F4FF; border:1px solid #E5DBFF; }
      .ao-saving-callout { display:flex; flex-direction:column; justify-content:center; background:#ECFDF5; border:1px solid #A7F3D0; }
      .ao-offer-caption { color:${C.t4}; font-size:7px; font-weight:800; letter-spacing:.08em; }
      .ao-offer-main { display:flex; align-items:baseline; justify-content:space-between; gap:7px; margin-top:5px; }
      .ao-offer-main strong { font:800 15px 'Sora',sans-serif; letter-spacing:-.03em; white-space:nowrap; }
      .ao-current-offer .ao-offer-main strong { color:${C.t2}; }
      .ao-new-offer .ao-offer-main strong { color:#5B21B6; }
      .ao-offer-main span { color:${C.t3}; font-size:8px; white-space:nowrap; }
      .ao-offer-sub { color:${C.t4}; font-size:8px; margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ao-change-arrow { display:grid; place-items:center; color:#A78BFA; }
      .ao-saving-callout span { color:#047857; font-size:8px; font-weight:700; display:flex; align-items:center; gap:3px; white-space:nowrap; }
      .ao-saving-callout strong { font:800 17px 'Sora',sans-serif; letter-spacing:-.035em; color:#047857; margin-top:3px; white-space:nowrap; }
      .ao-saving-callout small { color:#047857; font-size:8px; margin-top:2px; }
      .ao-caveat { display:flex; align-items:flex-start; gap:6px; margin-top:8px; border-radius:9px; padding:7px 9px; color:#92400E; background:#FFFBEB; border:1px solid #FDE68A; font-size:8px; line-height:1.45; }
      .ao-caveat svg { flex-shrink:0; }
      .ao-opportunity-actions { display:flex; gap:8px; margin-top:10px; }
      .ao-opportunity-actions > button { flex:1; }
      .ao-contact-banner { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px; border-radius:15px; background:#F4F7FF; border:1px solid #DDE7FF; margin-top:12px; }
      .ao-contact-copy { display:flex; align-items:center; gap:9px; min-width:0; }
      .ao-contact-icon { display:grid; place-items:center; width:34px; height:34px; background:#fff; color:#3159B7; border:1px solid #DDE7FF; border-radius:11px; flex-shrink:0; }
      .ao-contact-copy strong { display:block; font-size:10px; color:${C.t1}; }
      .ao-contact-copy span { display:block; color:${C.t3}; font-size:8px; line-height:1.4; margin-top:2px; }
      .ao-footer-note { margin:11px 3px 0; display:flex; align-items:flex-start; gap:6px; color:${C.t4}; font-size:8px; line-height:1.5; }
      .ao-footer-note svg { flex-shrink:0; }
      .ao-insight-panel { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:16px; padding:13px 15px; margin:0 0 12px; border:1px solid #DED6F8; border-radius:16px; background:linear-gradient(110deg,#F8F6FF,#fff); }
      .ao-insight-copy { display:flex; align-items:flex-start; gap:10px; min-width:0; }
      .ao-insight-copy p { margin:0; color:#353A50; font-size:10px; line-height:1.55; }
      .ao-insight-copy strong { color:#10152C; }
      .ao-insight-total { min-width:134px; padding:9px 12px; border-radius:12px; background:#ECFDF5; border:1px solid #BBF7D0; text-align:center; }
      .ao-insight-total span,.ao-insight-total small { display:block; color:#047857; font-size:8px; }
      .ao-insight-total strong { display:block; margin:2px 0; color:#047857; font:800 20px 'Sora',sans-serif; }
      .ao-selection-bar { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 11px; margin-bottom:8px; border:1px solid #E5E7EB; border-radius:12px; background:#fff; }
      .ao-select-all { display:inline-flex; align-items:center; gap:7px; color:#353A50; font-size:9px; font-weight:700; cursor:pointer; }
      .ao-select-all input,.ao-row-check input { width:15px; height:15px; accent-color:#6D28D9; }
      .ao-selection-total { display:flex; align-items:center; gap:10px; }
      .ao-selection-total span { color:#687087; font-size:9px; }
      .ao-selection-total strong { color:#047857; font:800 11px 'Sora',sans-serif; white-space:nowrap; }
      .ao-liability-row { display:grid; grid-template-columns:24px minmax(150px,1.2fr) minmax(110px,.9fr) minmax(110px,.9fr) minmax(100px,.7fr) auto; align-items:center; gap:10px; padding:12px; margin-bottom:7px; border:1px solid #E5E7EB; border-radius:15px; background:#fff; }
      .ao-liability-row.is-selected { border-color:#C9B8F5; background:linear-gradient(100deg,#FCFAFF,#fff 65%); box-shadow:0 4px 14px rgba(91,33,182,.05); }
      .ao-row-check { display:grid; place-items:center; }
      .ao-row-loan { display:flex; align-items:center; gap:9px; min-width:0; }
      .ao-row-icon { display:grid; place-items:center; width:34px; height:34px; flex:0 0 34px; border-radius:11px; color:#6D28D9; background:#F3E8FF; }
      .ao-row-loan strong,.ao-row-loan span,.ao-row-value strong,.ao-row-value span { display:block; }
      .ao-row-loan strong { color:#10152C; font-size:10px; line-height:1.35; }
      .ao-row-loan span,.ao-row-value span { margin-top:3px; color:#737A8D; font-size:8px; line-height:1.35; }
      .ao-row-value strong { color:#353A50; font-size:10px; }
      .ao-row-value .ao-green { color:#047857; font:800 14px 'Sora',sans-serif; }
      .ao-row-actions { display:flex; gap:6px; justify-content:flex-end; }
      .ao-row-actions button { min-height:32px; padding:0 9px; border:1px solid #DDD6FE; border-radius:9px; background:#fff; color:#5B21B6; font:700 8px Inter,sans-serif; cursor:pointer; white-space:nowrap; }
      .ao-row-actions button:hover { background:#F5F3FF; }
      .ao-batch-list { display:grid; gap:7px; margin:12px 0; }
      .ao-batch-list > div { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px; border:1px solid #E5E7EB; border-radius:11px; background:#FAFAFC; }
      .ao-batch-list strong,.ao-batch-list small { display:block; }
      .ao-batch-list strong { color:#10152C; font-size:9px; }
      .ao-batch-list small { margin-top:3px; color:#737A8D; font-size:8px; }
      .ao-batch-list b { color:#047857; font:800 11px 'Sora',sans-serif; white-space:nowrap; }
      .ao-batch-total { padding:11px; border:1px solid #BBF7D0; border-radius:12px; background:#ECFDF5; }
      .ao-batch-total span,.ao-batch-total small { display:block; color:#047857; font-size:8px; }
      .ao-batch-total strong { display:block; color:#047857; font:800 18px 'Sora',sans-serif; margin:3px 0; }
      .ao-modal-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; }
      .ao-modal-icon { display:grid; place-items:center; width:38px; height:38px; background:#F3E8FF; color:${C.rp}; border-radius:13px; }
      .ao-modal-close { border:1px solid ${C.border}; background:#fff; width:31px; height:31px; border-radius:10px; display:grid; place-items:center; color:${C.t3}; cursor:pointer; }
      .ao-modal-close:hover { background:#F8FAFC; color:${C.t1}; }
      .ao-modal-eyebrow { color:${C.rp}; font-size:8px; font-weight:800; letter-spacing:.09em; margin-bottom:4px; }
      .ao-modal-title { color:${C.t1}; font:800 17px/1.25 'Sora',sans-serif; margin:0; }
      .ao-modal-copy { color:${C.t3}; font-size:10px; line-height:1.55; margin:6px 0 14px; }
      .ao-selected-offer { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; padding:11px; border:1px solid #E7DFFF; border-radius:13px; background:#FAF8FF; }
      .ao-selected-offer span { display:block; color:${C.t4}; font-size:8px; }
      .ao-selected-offer strong { display:block; margin-top:4px; color:${C.t1}; font:750 11px 'Sora',sans-serif; }
      .ao-modal-note { display:flex; gap:7px; align-items:flex-start; padding:9px 10px; margin-top:12px; background:#F8FAFC; border:1px solid ${C.border}; border-radius:11px; color:${C.t3}; font-size:8px; line-height:1.5; }
      .ao-modal-note svg { flex-shrink:0; color:${C.rp}; }
      .ao-modal-actions { display:flex; gap:8px; margin-top:14px; }
      .ao-prefill-card { display:grid; gap:0; padding:3px 10px; background:#FAF8FF; border:1px solid #E7DFFF; border-radius:12px; }
      .ao-prefill-card > div { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 0; border-bottom:1px solid #EEE8F8; }
      .ao-prefill-card > div:last-child { border-bottom:0; }
      .ao-prefill-card span { color:${C.t4}; font-size:8px; }
      .ao-prefill-card strong { color:${C.t1}; font-size:9px; text-align:right; }
      .ao-consent { display:flex; align-items:flex-start; gap:8px; margin-top:12px; color:${C.t3}; font-size:8px; line-height:1.5; }
      .ao-consent input { accent-color:${C.rp}; flex-shrink:0; margin-top:1px; }
      .ao-demo-note { color:${C.t4}; font-size:8px; text-align:center; line-height:1.45; margin-top:8px; }
      .ao-modal-success { text-align:center; padding:8px 4px 0; }
      .ao-success-icon { display:grid; place-items:center; width:55px; height:55px; border-radius:18px; color:${C.suc}; background:${C.sucBg}; border:1px solid ${C.sucB}; margin:0 auto 13px; }
      .ao-modal-success h2 { color:${C.t1}; font:800 17px/1.3 'Sora',sans-serif; margin:5px 0 7px; }
      .ao-modal-success p { color:${C.t3}; font-size:10px; line-height:1.55; margin:0; }
      .ao-next-step { display:flex; gap:7px; text-align:left; align-items:flex-start; margin-top:13px; padding:10px; background:#F7F4FF; border:1px solid #E8DFFF; border-radius:11px; color:${C.t2}; font-size:9px; line-height:1.45; }
      .ao-next-step svg { color:${C.suc}; flex-shrink:0; }
      .ao-form-label { display:block; color:${C.t2}; font-size:9px; font-weight:700; margin:11px 0 5px; }
      .ao-select { width:100%; border:1px solid ${C.border2}; background:#fff; border-radius:10px; color:${C.t1}; padding:9px 10px; font:10px Inter,sans-serif; }
      .ao-full-modal-brand { display:flex; align-items:center; gap:10px; }
      .ao-full-modal-brand .ao-modal-title { font-size:14px; }
      .ao-full-total { display:grid; grid-template-columns:1fr 1fr; gap:8px; padding:12px; border:1px solid #BDEAD1; border-radius:13px; background:linear-gradient(120deg,#ECFDF5,#F7FEFA); }
      .ao-full-total span { display:block; color:#047857; font-size:8px; font-weight:700; }
      .ao-full-total strong { display:block; color:#047857; font:800 18px 'Sora',sans-serif; margin-top:3px; }
      .ao-full-total strong small { font:600 9px Inter,sans-serif; }
      .ao-full-total p { grid-column:1/-1; border-top:1px solid #CDEEDB; padding-top:7px; margin:2px 0 0; color:#4B6D5A; font-size:8px; line-height:1.4; }
      .ao-table-wrap { width:100%; overflow-x:auto; margin-top:12px; }
      .ao-comparison-table { width:100%; min-width:610px; border-collapse:collapse; text-align:left; }
      .ao-comparison-table th { padding:8px 9px; border-bottom:1px solid ${C.border}; background:#F8FAFC; color:${C.t4}; font-size:8px; text-transform:uppercase; letter-spacing:.06em; }
      .ao-comparison-table td { padding:11px 9px; border-bottom:1px solid #EEF1F5; color:${C.t2}; font-size:9px; vertical-align:middle; }
      .ao-comparison-table td strong,.ao-comparison-table td span { display:block; }
      .ao-comparison-table td strong { color:${C.t1}; font-size:9px; }
      .ao-comparison-table td span { margin-top:3px; color:${C.t4}; font-size:8px; }
      .ao-comparison-table .ao-table-saving strong { color:#047857; font:800 13px 'Sora',sans-serif; }
      .ao-comparison-table .ao-table-saving span { color:#047857; }
      .ao-table-apply { display:inline-flex; gap:4px; align-items:center; border:1px solid #D8CCFA; border-radius:9px; padding:6px 8px; background:#fff; color:${C.rp}; font:700 8px Inter,sans-serif; cursor:pointer; }
      .ao-full-footer { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:12px; }
      .ao-full-footer > span { display:flex; align-items:center; gap:5px; color:${C.t4}; font-size:8px; }
      @media(max-width:1000px) { .ao-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr));} .ao-summary-lead{grid-column:1/-1;} .ao-liability-row{grid-template-columns:24px minmax(145px,1.2fr) minmax(110px,1fr) minmax(90px,.8fr) auto;} .ao-row-match{display:none;} }
      @media(max-width:760px) { .ao-hero{padding:15px 13px 12px;border-radius:17px;} .ao-hero-main{align-items:flex-start;flex-direction:column;} .ao-brand-line{align-items:flex-start;gap:10px;} .ao-hero h1{font-size:17px;} .ao-hero p{font-size:9px;} .anika-motion-mark{width:44px;height:44px;border-radius:14px;} .anika-motion-mark img{width:29px;height:29px;} .anika-motion-ring{border-radius:12px;} .anika-motion-ring-two{border-radius:14px;} .ao-hero-meta{margin:10px 0;gap:8px 12px;} .ao-run-button{width:100%;} .ao-summary-grid{gap:6px;} .ao-summary-lead,.ao-summary-stat{padding:9px;} .ao-summary-lead strong{font-size:21px;} .ao-summary-stat strong{font-size:13px;} .ao-section-head{align-items:flex-start;flex-direction:column;} .ao-insight-panel{grid-template-columns:1fr;gap:9px;padding:11px;} .ao-insight-total{display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;} .ao-insight-total strong{font-size:16px;margin:0;} .ao-insight-total small{max-width:120px;text-align:right;} .ao-selection-bar{align-items:flex-start;flex-direction:column;} .ao-selection-total{width:100%;justify-content:space-between;} .ao-liability-row{grid-template-columns:22px minmax(0,1fr) auto;gap:8px;padding:10px;} .ao-row-current,.ao-row-match{grid-column:2/3;} .ao-row-saving{grid-column:3/4;grid-row:1/3;text-align:right;} .ao-row-actions{grid-column:2/4;justify-content:flex-start;} .ao-row-actions button{flex:1;min-height:36px;} .ao-contact-banner{align-items:flex-start;flex-direction:column;} .ao-contact-banner > button{width:100%;justify-content:center;} .ao-modal-actions{flex-direction:column-reverse;} .ao-modal-actions > button{width:100%;} }
    `}</style>

    {applyOpp && <StartApplicationModal opportunity={applyOpp} onClose={() => setApplyOpp(null)} onContinue={() => { setApplyOpp(null); navigate("Messaging"); }} />}
    {compareOpp && <OpportunityComparisonModal opportunity={compareOpp} onClose={() => setCompareOpp(null)} onApply={(opportunity) => { setCompareOpp(null); setApplyOpp(opportunity); }} />}
    {showFullCompare && <FullComparisonModal onClose={() => setShowFullCompare(false)} onApply={(opportunity) => { setShowFullCompare(false); setApplyOpp(opportunity); }} />}
    {showContact && <ContactLumioModal onClose={() => setShowContact(false)} />}
    {showBatchStart && <SelectedApplicationsModal opportunities={selectedMatches} onClose={() => setShowBatchStart(false)} />}

    <Header onRun={runComparison} running={running} lastRun={lastRun} />
    <section className="ao-insight-panel" aria-label="Anika AI explanation">
      <div className="ao-insight-copy"><AnikaMotionMark small /><p><strong>Moses, I compared your vehicle loan, credit card and investment mortgage with options from Lumio’s participating lenders.</strong> I found {ANIKA_OPPS.length} potential ways to reduce repayments. Select the loans you want to explore. The savings shown are estimates before fees, payout costs and eligibility checks.</p></div>
      <div className="ao-insight-total"><span>Potential savings across all matches</span><strong>${monthlySavings}/mo</strong><small>${annualSavings.toLocaleString("en-AU")} annualised</small></div>
    </section>
    <div className="ao-section-head">
      <div><h2>Choose loans to optimise</h2><p>Compare your current repayment with Anika’s indicative lender match.</p></div>
      <button type="button" className="ao-contact-link" onClick={() => setShowFullCompare(true)}><FileSearch size={13} /> View full comparison</button>
    </div>
    <div className="ao-selection-bar">
      <label className="ao-select-all"><input type="checkbox" checked={selectedOpportunities.length === ANIKA_OPPS.length} onChange={(event) => setSelectedOpportunities(event.target.checked ? ANIKA_OPPS.map((item) => item.type) : [])} /> Select all {ANIKA_OPPS.length} opportunities</label>
      <div className="ao-selection-total"><span>{selectedMatches.length} selected · ${selectedMonthlySavings} monthly estimate</span><PrimaryButton disabled={!selectedMatches.length} onClick={() => setShowBatchStart(true)} style={{ justifyContent: "center", minHeight: 36, padding: "0 12px", fontSize: 9, opacity: selectedMatches.length ? 1 : .5 }}>Start application{selectedMatches.length > 1 ? ` for ${selectedMatches.length} loans` : ""} <ArrowRight size={14} /></PrimaryButton></div>
    </div>
    {ANIKA_OPPS.map((opportunity) => {
      const selected = selectedOpportunities.includes(opportunity.type);
      const currentRate = opportunity.type.includes("Vehicle") ? "7.49%" : opportunity.type.includes("Credit") ? "20.49%" : "6.74%";
      const currentLender = opportunity.subtitle.split("·")[0].trim();
      const rowClass = selected ? "ao-liability-row is-selected" : "ao-liability-row";
      const balance = opportunity.subtitle.match(/\$[\d,]+/)?.[0] ?? "Current balance on file";
      return <article key={opportunity.type} className={rowClass}>
        <label className="ao-row-check"><input type="checkbox" checked={selected} onChange={() => toggleOpportunity(opportunity.type)} aria-label={`Select ${opportunity.type}`} /></label>
        <div className="ao-row-loan"><span className="ao-row-icon">{opportunity.type.includes("Vehicle") ? <WalletCards size={17} /> : opportunity.type.includes("Credit") ? <CreditCard size={17} /> : <Landmark size={17} />}</span><div><strong>{opportunity.type}</strong><span>{currentLender} · {balance}</span></div></div>
        <div className="ao-row-value ao-row-current"><span>Current repayment · {currentRate}</span><strong>{opportunity.oldRepay}</strong></div>
        <div className="ao-row-value ao-row-match"><span>{opportunity.lender} · {opportunity.newRate}</span><strong>{opportunity.newRepay}</strong></div>
        <div className="ao-row-value ao-row-saving"><span>Potential saving</span><strong className="ao-green">{opportunity.saving}</strong></div>
        <div className="ao-row-actions"><button type="button" onClick={() => setCompareOpp(opportunity)}>Compare</button><button type="button" onClick={() => setApplyOpp(opportunity)}>Start application</button></div>
      </article>;
    })}

    <div className="ao-contact-banner">
      <div className="ao-contact-copy"><span className="ao-contact-icon"><Headset size={17} /></span><div><strong>Want a person to walk you through it?</strong><span>Talk with the Lumio team about potential savings, lender terms or application steps.</span></div></div>
      <PrimaryButton onClick={() => setShowContact(true)} style={{ justifyContent: "center", minHeight: 38, fontSize: 10, whiteSpace: "nowrap" }}><MessageCircle size={14} /> Request a call back</PrimaryButton>
    </div>
    <p className="ao-footer-note"><Info size={12} /> These lender matches and repayment amounts are illustrative estimates based on sample profile data. Rate, fees, terms, eligibility and savings require lender verification and may change. A profile-fit score is not an approval decision.</p>
  </div>;
}

function OpportunityComparisonModal({
  opportunity,
  onClose,
  onApply,
}: {
  opportunity: AnikaOpportunity;
  onClose: () => void;
  onApply: (opportunity: AnikaOpportunity) => void;
}) {
  const currentRate = opportunity.type.includes("Vehicle") ? "7.49%" : opportunity.type.includes("Credit") ? "20.49%" : "6.74%";
  const currentLender = opportunity.subtitle.split("·")[0].trim();
  return <ModalShell onClose={onClose} zIndex={300} style={{ maxWidth: 600, width: "100%", padding: 23, maxHeight: "90dvh", overflowY: "auto" }}>
    <div className="ao-modal-head"><div className="ao-full-modal-brand"><AnikaMotionMark small /><div><div className="ao-modal-eyebrow">ANIKA AI MATCH ANALYSIS</div><h2 className="ao-modal-title">{opportunity.type}</h2></div></div><button className="ao-modal-close" type="button" aria-label="Close comparison" onClick={onClose}><X size={17} /></button></div>
    <div className="ao-selected-offer" style={{ marginBottom: 12 }}><div><span>Current lender</span><strong>{currentLender}</strong></div><div><span>Panel match</span><strong>{opportunity.lender}</strong></div><div><span>Profile fit</span><strong>{opportunity.prob}%</strong></div></div>
    <div className="ao-table-wrap"><table className="ao-comparison-table"><thead><tr><th>Comparison</th><th>Current loan</th><th>Panel match</th></tr></thead><tbody>
      <tr><td>Interest rate</td><td>{currentRate} p.a.</td><td>{opportunity.newRate} p.a.</td></tr>
      <tr><td>Monthly repayment</td><td>{opportunity.oldRepay}</td><td>{opportunity.newRepay}</td></tr>
      <tr><td>Estimated reduction</td><td>Not shown</td><td className="ao-table-saving"><strong>{opportunity.saving}</strong></td></tr>
      <tr><td>Estimated annual reduction</td><td>Not shown</td><td className="ao-table-saving"><strong>{opportunity.annualSaving}/yr</strong></td></tr>
      <tr><td>Loan amount / balance</td><td>{opportunity.subtitle.match(/\$[\d,]+/)?.[0] ?? "On file"}</td><td>Subject to full assessment</td></tr>
    </tbody></table></div>
    <div className="ao-modal-note"><Info size={15} /><span>Repayment estimates may use different terms or structures from your current loan. Fees and payout costs are not included; ask Lumio to compare the total cost before proceeding.</span></div>
    <div className="ao-modal-actions"><OutlineButton onClick={onClose} style={{ flex: 1, justifyContent: "center", minHeight: 40 }}>Close</OutlineButton><PrimaryButton onClick={() => onApply(opportunity)} style={{ flex: 1.5, justifyContent: "center", minHeight: 40 }}>Start this application <ArrowRight size={15} /></PrimaryButton></div>
  </ModalShell>;
}
