import { useEffect, useMemo, useState, type ReactNode } from "react";
import { assetUrl } from "@/shared/lib/assetUrl";
import { fmt } from "@/shared/lib/format";
import { useViewport } from "@/shared/hooks/useViewport";
import type { PageKey } from "@/navigation/pageMap";
import contactSheet from "@/assets/img/contacts/lumio-team-contact-sheet.webp";
import { APPLICANTS, APPLICATION, APPLICATION_STAGES, type Applicant } from "./applicationData";
import {
  REMINDER_RULES,
  appendReminderLog,
  applicantProgress,
  applicationStage,
  buildReminderMessage,
  canSendReminder,
  formatDateTime,
  readReminderLog,
  relativeTime,
  type ReminderChannel,
  type ReminderLogEntry,
} from "./jointApplication";
import { LoanSummary, PROPOSAL_STYLES, ProposalCenter } from "./ProposalViews";

const STYLES = `
.aip{position:relative;overflow:hidden;margin-bottom:14px;padding:20px;border:1px solid #DCD7FA;border-radius:20px;background:linear-gradient(125deg,#fff 0%,#F9F8FF 62%,#F3F0FF 100%);box-shadow:0 8px 24px rgba(48,35,116,.07);color:#0A0F2C;font-size:11px}
.aip *{box-sizing:border-box}
.aip h2,.aip h3,.aip h4{margin:0}
.aip-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.aip-eyebrow{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:#7C3AED;font-size:9px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.aip-eyebrow i{display:grid;place-items:center;width:28px;height:28px;border-radius:10px;background:#EEEAFE;font-size:15px}
.aip-title{font:700 17px/1.3 Sora,Inter,sans-serif;letter-spacing:-.02em}
.aip-meta{margin-top:4px;color:#64748B;font-size:10.5px}
.aip-pill{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:99px;border:1px solid #CDC5F5;background:#F4F1FF;color:#5E42C5;font-size:10px;font-weight:750;white-space:nowrap}
.aip-pill--wait{border-color:#F1D28C;background:#FFF9E8;color:#946200}
.aip-pill--ok{border-color:#B7E8D3;background:#F0FBF6;color:#087A50}
.aip-stages{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:16px 0 4px}
.aip-stage span{display:block;height:5px;border-radius:99px;background:#E6E7F0}
.aip-stage--done span{background:linear-gradient(90deg,#416BFF,#7852E8)}
.aip-stage--current span{background:linear-gradient(90deg,#F5B83D,#F59E0B)}
.aip-stage small{display:block;margin-top:6px;color:#94A3B8;font-size:9.5px;font-weight:600;line-height:1.3}
.aip-stage--current small{color:#946200;font-weight:750}
.aip-stage--done small{color:#64748B}
.aip-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:12px;margin-top:14px}
.aip-card{min-width:0;padding:14px;border:1px solid #E8E5F5;border-radius:15px;background:rgba(255,255,255,.9)}
.aip-card-h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:11px}
.aip-card-h h3{font:700 12.5px/1.3 Sora,Inter,sans-serif}
.aip-card-h span{color:#94A3B8;font-size:9.5px}
.aip-veh-img{position:relative;aspect-ratio:16/9;border-radius:12px;background:#EEF0F6 center/cover no-repeat;overflow:hidden}
.aip-veh-badges{position:absolute;left:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap}
.aip-badge{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:99px;background:rgba(255,255,255,.92);color:#1E293B;font-size:9.5px;font-weight:750;box-shadow:0 2px 8px rgba(15,23,42,.12)}
.aip-badge--green{color:#087A50}
.aip-veh-name{margin-top:11px;font:700 14px/1.3 Sora,Inter,sans-serif}
.aip-veh-variant{margin-top:2px;color:#64748B;font-size:10.5px}
.aip-specs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:11px}
.aip-spec{padding:8px 9px;border-radius:10px;background:#F8F9FC;border:1px solid #EEF0F5;min-width:0}
.aip-spec dt{color:#94A3B8;font-size:8.5px;font-weight:750;text-transform:uppercase;letter-spacing:.05em}
.aip-spec dd{margin:3px 0 0;color:#1E293B;font-size:10.5px;font-weight:700;overflow-wrap:anywhere}
.aip-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.aip-chip{padding:4px 8px;border-radius:8px;background:#F3F0FF;color:#5E42C5;font-size:9.5px;font-weight:650}
.aip-seller{display:flex;align-items:center;gap:9px;margin-top:11px;padding-top:11px;border-top:1px solid #EEEAF7}
.aip-seller i{display:grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:10px;background:#EFF6FF;color:#2563EB;font-size:16px}
.aip-seller b{display:block;font-size:10.5px}
.aip-seller small{display:block;color:#64748B;font-size:9.5px;margin-top:2px}
.aip-rows{display:grid;grid-template-columns:1fr auto;gap:7px 0;font-size:10.5px}
.aip-rows b{padding-left:12px}
.aip-rows span{color:#64748B}
.aip-rows b{text-align:right}
.aip-rows .aip-total{padding-top:8px;border-top:1px solid #EEEAF7;color:#0A0F2C;font-weight:750}
.aip-repay{display:flex;justify-content:space-between;align-items:flex-end;gap:8px;margin-bottom:12px;padding:12px;border-radius:12px;background:linear-gradient(110deg,#F6F3FF,#EEF2FF)}
.aip-repay strong{font:700 22px/1 Sora,Inter,sans-serif}
.aip-repay small{display:block;color:#64748B;font-size:9.5px;margin-top:4px}
.aip-repay em{font-style:normal;padding:4px 7px;border-radius:8px;background:#fff;color:#7C3AED;font-size:9.5px;font-weight:750;white-space:nowrap}
.aip-lender{display:flex;align-items:center;justify-content:space-between;gap:9px;margin-top:12px;padding-top:11px;border-top:1px solid #EEEAF7}
.aip-lender-l{display:flex;align-items:center;gap:9px;min-width:0}
.aip-logo{display:grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:10px;background:linear-gradient(145deg,#E94250,#B91F3A);color:#fff;font:800 17px/1 Inter,sans-serif}
.aip-avatar{display:grid;place-items:center;width:36px;height:36px;flex:0 0 36px;border-radius:50%;background:linear-gradient(145deg,#7C3AED,#2563EB);color:#fff;font-weight:800;font-size:12px}
.aip-avatar--partner{background:linear-gradient(145deg,#F59E0B,#EC4899)}
.aip-photo{width:36px;height:36px;flex:0 0 36px;border-radius:50%;background-size:200% 200%;background-position:0 0;border:2px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,.14)}
.aip-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:8px 13px;border:0;border-radius:11px;background:linear-gradient(135deg,#7C3AED,#2563EB);color:#fff;font:700 10.5px Inter,sans-serif;cursor:pointer;white-space:nowrap}
.aip-btn:disabled{opacity:.45;cursor:not-allowed}
.aip-btn--ghost{background:#fff;color:#5E42C5;border:1px solid #DCD7FA}
.aip-btn:focus-visible,.aip-seg button:focus-visible,.aip input:focus-visible,.aip select:focus-visible,.aip textarea:focus-visible{outline:2px solid #7C3AED;outline-offset:2px}
.aip-app-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.aip-person{padding:13px;border:1px solid #ECEAF5;border-radius:13px;background:#fff}
.aip-person--wait{border-color:#F0DDAA;background:linear-gradient(105deg,#FFFCF3,#fff)}
.aip-person-h{display:flex;align-items:center;gap:9px}
.aip-person-h b{display:block;font-size:11.5px}
.aip-person-h small{display:block;color:#64748B;font-size:9.5px;margin-top:2px}
.aip-person-h .aip-pill{margin-left:auto;padding:5px 8px;font-size:9px}
.aip-bar{height:6px;margin:11px 0 5px;border-radius:99px;background:#ECEDF4;overflow:hidden}
.aip-bar span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,#416BFF,#7852E8)}
.aip-person--wait .aip-bar span{background:linear-gradient(90deg,#F5B83D,#F59E0B)}
.aip-bar-l{display:flex;justify-content:space-between;color:#64748B;font-size:9.5px}
.aip-tasks{display:grid;gap:7px;margin:11px 0 0;padding:0;list-style:none}
.aip-task{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:7px;align-items:start;font-size:10.5px}
.aip-task i{display:grid;place-items:center;width:17px;height:17px;border-radius:50%;font-size:10px;border:1px solid #E4E6EF;background:#F8F9FC;color:#A5AABC}
.aip-task--done i{border-color:#C9EBD8;background:#E9F8F0;color:#15956C}
.aip-task--in_progress i{border-color:#F0D38F;background:#FFF5D9;color:#A66B08}
.aip-task small{display:block;color:#94A3B8;font-size:9px;margin-top:2px}
.aip-task em{font-style:normal;font-size:9px;font-weight:700;color:#94A3B8;white-space:nowrap}
.aip-task--done em{color:#15956C}
.aip-task--in_progress em{color:#A66B08}
.aip-privacy{display:flex;gap:7px;align-items:flex-start;margin-top:11px;padding:9px 10px;border-radius:10px;background:#F8FAFC;color:#64748B;font-size:9.5px;line-height:1.45}
.aip-privacy i{color:#087A50;font-size:14px}
.aip-remind{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:11px}
.aip-remind small{color:#64748B;font-size:9.5px;line-height:1.4}
.aip-anika{display:flex;gap:9px;align-items:flex-start;margin-top:10px;padding:11px 12px;border:1px solid #E6DFFF;border-radius:12px;background:linear-gradient(110deg,#F8F6FF,#F2EEFF);color:#475569;font-size:10px;line-height:1.55}
.aip-anika>i{display:grid;place-items:center;width:25px;height:25px;flex:0 0 25px;border-radius:9px;background:linear-gradient(145deg,#7455E8,#A076FF);color:#fff;font-size:14px}
.aip-anika strong{display:block;margin-bottom:2px;color:#7C3AED;font-size:8.5px;letter-spacing:.05em}
.aip-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px}
.aip-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.aip-field--wide{grid-column:span 2}
.aip-field--full{grid-column:1/-1}
.aip-field label,.aip-field legend{color:#334155;font-size:10px;font-weight:700}
.aip-field input,.aip-field select,.aip-field textarea{width:100%;min-height:36px;padding:7px 10px;border:1px solid #DDE1EA;border-radius:10px;background:#fff;color:#0A0F2C;font:500 11px Inter,sans-serif}
.aip-field textarea{min-height:64px;resize:vertical}
.aip-field [aria-invalid=true]{border-color:#E5A3A3;background:#FFFBFB}
.aip-err{color:#B91C1C;font-size:9.5px}
.aip-help{color:#94A3B8;font-size:9.5px}
.aip-radios{display:flex;gap:8px;flex-wrap:wrap;border:0;padding:0;margin:0}
.aip-radios input{width:auto!important;min-height:0!important;margin:0;padding:0}
.aip-radios label{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;padding:7px 10px;border:1px solid #DDE1EA;border-radius:10px;background:#fff;font-weight:600;cursor:pointer}
.aip-warn{display:flex;gap:7px;padding:9px 11px;border-radius:10px;background:#FFF9E8;border:1px solid #F1D28C;color:#7A5200;font-size:10px;line-height:1.45}
.aip-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px}
.aip-modal-bg{position:fixed;inset:0;z-index:600;display:grid;place-items:center;padding:16px;background:rgba(10,15,44,.45)}
.aip-modal{width:min(480px,100%);max-height:calc(100dvh - 32px);overflow:auto;padding:18px;border-radius:20px;background:#fff;box-shadow:0 24px 80px rgba(10,15,44,.25)}
.aip-preview{white-space:pre-wrap;padding:11px 12px;border-radius:12px;background:#F1F5F9;color:#1E293B;font-size:10.5px;line-height:1.5}
.aip-toast{display:flex;gap:7px;align-items:center;margin-top:10px;padding:9px 11px;border-radius:10px;background:#F0FBF6;color:#087A50;font-size:10px;font-weight:650}
.aip-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media(max-width:1100px){.aip-specs{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:900px){.aip-grid,.aip-app-grid{grid-template-columns:1fr}.aip-form{grid-template-columns:1fr 1fr}}
@media(max-width:600px){.aip{padding:15px}.aip-form{grid-template-columns:1fr}.aip-field--wide{grid-column:auto}.aip-stages small{font-size:8.5px}}
`;

const initials = (a: Applicant) => `${a.firstName[0]}${a.lastName[0]}`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function Field({ id, label, error, help, wide, full, children }: { id: string; label: string; error?: string; help?: string; wide?: boolean; full?: boolean; children: ReactNode }) {
  return (
    <div className={`aip-field ${wide ? "aip-field--wide" : ""} ${full ? "aip-field--full" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <span className="aip-err" id={`${id}-err`}>{error}</span> : help ? <span className="aip-help">{help}</span> : null}
    </div>
  );
}

function ReminderDialog({ sender, partner, log, onClose, onSent }: { sender: Applicant; partner: Applicant; log: ReminderLogEntry[]; onClose: () => void; onSent: (entry: ReminderLogEntry) => void }) {
  const [channel, setChannel] = useState<ReminderChannel>("sms");
  const [note, setNote] = useState("");
  const decision = canSendReminder(partner, log, channel);
  const message = buildReminderMessage(sender, partner, APPLICATION.id, note);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const channels: { k: ReminderChannel; label: string; detail: string }[] = [
    { k: "sms", label: "SMS", detail: partner.maskedMobile ?? "No mobile on file" },
    { k: "email", label: "Email", detail: partner.maskedEmail ?? "No email on file" },
    { k: "in_app", label: "Lumio app only", detail: "Shows next time they sign in" },
  ];

  const send = () => {
    if (!decision.allowed) return;
    onSent({ sentAt: new Date().toISOString(), channel, scheduledFor: decision.scheduledFor?.toISOString(), note: note.trim() || undefined });
  };

  return (
    <div className="aip-modal-bg" onClick={onClose}>
      <section className="aip-modal" role="dialog" aria-modal="true" aria-labelledby="aip-remind-title" onClick={(e) => e.stopPropagation()}>
        <div className="aip-card-h">
          <h3 id="aip-remind-title">Remind {partner.firstName} to finish</h3>
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onClose} aria-label="Close">
            <i className="ti ti-x" aria-hidden="true" />
          </button>
        </div>
        <fieldset className="aip-field aip-field--full" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>Send by</legend>
          <div className="aip-radios" style={{ marginTop: 6 }}>
            {channels.map((c) => (
              <label key={c.k}>
                <input type="radio" name="aip-channel" checked={channel === c.k} onChange={() => setChannel(c.k)} />
                <span>
                  {c.label} <small style={{ color: "#94A3B8", fontWeight: 500 }}>· {c.detail}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div style={{ marginTop: 12 }}>
          <Field id="aip-note" label="Add a personal note (optional)" help={`${note.length}/${REMINDER_RULES.noteMaxLength} characters`}>
            <textarea id="aip-note" maxLength={REMINDER_RULES.noteMaxLength} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The dealer can hold the car until Friday." />
          </Field>
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="aip-help" style={{ marginBottom: 5, fontWeight: 700, color: "#334155" }}>Message preview</div>
          <div className="aip-preview">{message}</div>
        </div>
        {decision.scheduledFor && (
          <div className="aip-warn" style={{ marginTop: 10 }}>
            <i className="ti ti-moon" aria-hidden="true" />
            <span>It's after 8 pm for {partner.firstName}, so this will send at {formatDateTime(decision.scheduledFor, partner.timeZone)}.</span>
          </div>
        )}
        {!decision.allowed && decision.reason && (
          <div className="aip-warn" style={{ marginTop: 10 }}>
            <i className="ti ti-clock-pause" aria-hidden="true" />
            <span>
              {decision.reason}
              {decision.nextAllowedAt ? ` Next reminder available ${formatDateTime(decision.nextAllowedAt)}.` : ""}
            </span>
          </div>
        )}
        <p className="aip-help" style={{ margin: "10px 0 0", lineHeight: 1.5 }}>
          The reminder lists step names only. It never includes your figures or {partner.firstName}'s. You can send one every {REMINDER_RULES.cooldownHours} hours, up to {REMINDER_RULES.maxPerSevenDays} a week.
        </p>
        <div className="aip-actions">
          <button type="button" className="aip-btn aip-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="aip-btn" onClick={send} disabled={!decision.allowed}>
            <i className="ti ti-send" aria-hidden="true" />
            {decision.scheduledFor ? "Schedule reminder" : "Send reminder"}
          </button>
        </div>
      </section>
    </div>
  );
}

function JointApplicants({ navigate }: { navigate?: (page: PageKey) => void }) {
  const you = APPLICANTS.find((a) => a.isYou)!;
  const partner = APPLICANTS.find((a) => !a.isYou)!;
  const [log, setLog] = useState<ReminderLogEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => setLog(readReminderLog(APPLICATION.id, partner.id)), [partner.id]);

  const p = applicantProgress(partner);
  const y = applicantProgress(you);
  const precheck = canSendReminder(partner, log, "in_app");
  const last = log.at(-1);
  const anikaText = p.submitted
    ? `Both of you have submitted. ${APPLICATION.analyst.name} is reviewing your joint application.`
    : `${partner.firstName} has finished ${p.done} of ${p.total} steps. Next is ${p.next?.label.toLowerCase()}${p.next?.hint ? ` (${p.next.hint.toLowerCase()})` : ""}. Lumio can't assess the application until ${partner.firstName} submits, so the dealer's hold on the car depends on it.`;

  const onSent = (entry: ReminderLogEntry) => {
    setLog(appendReminderLog(APPLICATION.id, partner.id, entry));
    setOpen(false);
    const via = entry.channel === "sms" ? "SMS" : entry.channel === "email" ? "email" : "the Lumio app";
    setToast(entry.scheduledFor ? `Reminder scheduled for ${formatDateTime(entry.scheduledFor, partner.timeZone)} by ${via}.` : `Reminder sent to ${partner.firstName} by ${via}.`);
  };

  const card = (a: Applicant, prog: ReturnType<typeof applicantProgress>, showTasks: boolean) => (
    <article className={`aip-person ${prog.submitted ? "" : "aip-person--wait"}`} aria-label={`${a.firstName} ${a.lastName}, ${a.role}`}>
      <div className="aip-person-h">
        <span className={`aip-avatar ${a.isYou ? "" : "aip-avatar--partner"}`} aria-hidden="true">{initials(a)}</span>
        <span>
          <b>{a.isYou ? "You" : `${a.firstName} ${a.lastName}`}</b>
          <small>{a.role}{a.relationship ? ` · ${a.relationship}` : ""}</small>
        </span>
        <span className={`aip-pill ${prog.submitted ? "aip-pill--ok" : "aip-pill--wait"}`}>
          <i className={`ti ${prog.submitted ? "ti-circle-check" : "ti-hourglass"}`} aria-hidden="true" />
          {prog.submitted ? "Submitted" : prog.state === "in_progress" ? "In progress" : "Not started"}
        </span>
      </div>
      <div className="aip-bar" role="progressbar" aria-label={`${a.firstName}'s progress`} aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}>
        <span style={{ width: `${prog.percent}%` }} />
      </div>
      <div className="aip-bar-l">
        <span>{prog.done} of {prog.total} steps</span>
        <span>{prog.submitted ? `Submitted ${shortDate(a.submittedAt!)}` : `Last active ${relativeTime(a.lastActiveAt)}`}</span>
      </div>
      {showTasks && (
        <ul className="aip-tasks">
          {a.tasks.map((t) => (
            <li key={t.id} className={`aip-task aip-task--${t.status}`}>
              <i className={`ti ${t.status === "done" ? "ti-check" : t.status === "in_progress" ? "ti-dots" : "ti-circle"}`} aria-hidden="true" />
              <span>{t.label}<small>{t.hint}</small></span>
              <em>{t.status === "done" ? "Done" : t.status === "in_progress" ? "In progress" : "To do"}</em>
            </li>
          ))}
        </ul>
      )}
    </article>
  );

  return (
    <section className="aip-card" style={{ marginTop: 12 }} aria-labelledby="aip-joint-title">
      <div className="aip-card-h">
        <h3 id="aip-joint-title">Joint applicants</h3>
        <span>Both must submit before Lumio can assess</span>
      </div>
      <div className="aip-app-grid">
        {card(you, y, true)}
        <div>
          {partner.sharesProgress ? card(partner, p, true) : (
            <article className="aip-person">
              <div className="aip-person-h"><span className="aip-avatar aip-avatar--partner">{initials(partner)}</span><span><b>{partner.firstName} {partner.lastName}</b><small>{partner.role}</small></span></div>
              <p className="aip-help" style={{ marginTop: 10 }}>{partner.firstName} hasn't chosen to share step-by-step progress. You'll see when they submit.</p>
            </article>
          )}
        </div>
      </div>

      {!p.submitted && (
        <>
          <div className="aip-privacy">
            <i className="ti ti-shield-lock" aria-hidden="true" />
            <span>{partner.firstName} agreed to share which steps are done. You can't see {partner.firstName}'s income, expenses, documents or credit file, and {partner.firstName} can't see yours.</span>
          </div>
          <div className="aip-remind">
            <small>
              {last
                ? `Last reminder ${relativeTime(last.sentAt)} by ${last.channel === "sms" ? "SMS" : last.channel === "email" ? "email" : "app"}${last.scheduledFor ? `, scheduled for ${formatDateTime(last.scheduledFor, partner.timeZone)}` : ""}. ${precheck.sentInLastWeek}/${REMINDER_RULES.maxPerSevenDays} this week.`
                : `No reminders sent yet. ${partner.firstName} was last active ${relativeTime(partner.lastActiveAt)}.`}
            </small>
            <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="aip-btn aip-btn--ghost" onClick={() => navigate?.("Messaging")}>
                <i className="ti ti-message-circle" aria-hidden="true" /> Ask analyst to follow up
              </button>
              <button type="button" className="aip-btn" onClick={() => setOpen(true)} disabled={!precheck.allowed} title={precheck.allowed ? undefined : precheck.reason}>
                <i className="ti ti-bell-ringing" aria-hidden="true" /> Remind {partner.firstName}
              </button>
            </span>
          </div>
          {!precheck.allowed && precheck.reason && <p className="aip-help" style={{ margin: "6px 0 0", textAlign: "right" }}>{precheck.reason}{precheck.nextAllowedAt ? ` Next: ${formatDateTime(precheck.nextAllowedAt)}.` : ""}</p>}
          {toast && <div className="aip-toast" role="status"><i className="ti ti-circle-check" aria-hidden="true" />{toast}</div>}
        </>
      )}

      <div className="aip-anika">
        <i className="ti ti-sparkles" aria-hidden="true" />
        <span><strong>ANIKA · JOINT APPLICATION GUIDE</strong>{anikaText}</span>
      </div>
      {open && <ReminderDialog sender={you} partner={partner} log={log} onClose={() => setOpen(false)} onSent={onSent} />}
    </section>
  );
}

export function ApplicationInProgress({ navigate }: { navigate?: (page: PageKey) => void }) {
  const { isMobile } = useViewport();
  const stage = useMemo(() => applicationStage(APPLICANTS), []);
  const { loan, vehicle: v, analyst } = APPLICATION;
  const waitingNames = stage.waitingOn.map((a) => a.firstName).join(" and ");

  return (
    <section className="aip" aria-labelledby="aip-title">
      <style>{STYLES + PROPOSAL_STYLES}</style>
      <div className="aip-head">
        <div style={{ minWidth: 0 }}>
          <div className="aip-eyebrow"><i className="ti ti-clipboard-list" aria-hidden="true" />Application in progress</div>
          <h2 className="aip-title" id="aip-title">{v.year} {v.make} {v.model} {v.variant.split(" ")[0]}</h2>
          <div className="aip-meta">{APPLICATION.id} · {APPLICATION.type} · {APPLICATION.product} · Started {shortDate(APPLICATION.startedAt)}</div>
        </div>
        <span className={`aip-pill ${stage.blocked ? "aip-pill--wait" : ""}`}>
          <i className={`ti ${stage.blocked ? "ti-hourglass" : "ti-loader"}`} aria-hidden="true" />
          {stage.blocked ? `Waiting on ${waitingNames}` : stage.label}
        </span>
      </div>

      <ol className="aip-stages" aria-label={`Stage ${stage.index + 1} of ${APPLICATION_STAGES.length}: ${stage.label}`} style={{ listStyle: "none", padding: 0 }}>
        {APPLICATION_STAGES.map((s, i) => (
          <li key={s} className={`aip-stage ${i < stage.index ? "aip-stage--done" : i === stage.index ? "aip-stage--current" : ""}`}>
            <span />
            <small>{s}{i === stage.index ? (stage.blocked ? ` · ${stage.waitingOn.length === 1 ? `1 of ${APPLICANTS.length} done` : "waiting"}` : " · now") : ""}</small>
          </li>
        ))}
      </ol>

      <ProposalCenter />

      <div className="aip-grid">
        <section className="aip-card" aria-labelledby="aip-vehicle-title">
          <div className="aip-card-h"><h3 id="aip-vehicle-title">Vehicle being financed</h3><span>From Lumio marketplace</span></div>
          <div className="aip-veh-img" role="img" aria-label={`${v.year} ${v.make} ${v.model} ${v.variant} in ${v.colour}`} style={{ backgroundImage: `url(${v.image})` }}>
            <div className="aip-veh-badges">
              <span className="aip-badge">{v.condition}</span>
              <span className="aip-badge aip-badge--green"><i className="ti ti-shield-check" aria-hidden="true" />PPSR clear</span>
              <span className="aip-badge"><i className="ti ti-star-filled" style={{ color: "#F59E0B" }} aria-hidden="true" />{v.safetyRating}-star ANCAP</span>
            </div>
          </div>
          <div className="aip-veh-name">{v.year} {v.make} {v.model}</div>
          <div className="aip-veh-variant">{v.variant} · {v.colour}</div>
          <dl className="aip-specs" style={{ margin: "11px 0 0" }}>
            {[
              ["Odometer", v.odometer ? `${v.odometer.toLocaleString()} km` : "0 km (new)"],
              ["Fuel", v.fuel],
              ["Engine", v.engine],
              ["Power", v.power],
              ["Transmission", v.transmission],
              ["Body", v.body],
              ["Seats", String(v.seats)],
              ["Price", fmt(loan.vehiclePrice)],
            ].map(([k, val]) => <div className="aip-spec" key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
          </dl>
          <div className="aip-chips">{v.features.map((f) => <span className="aip-chip" key={f}>{f}</span>)}</div>
          <div className="aip-seller">
            <i className="ti ti-building-store" aria-hidden="true" />
            <span><b>{v.seller.name}</b><small>{v.seller.location} · {v.seller.phone} · {v.seller.email}</small></span>
          </div>
        </section>

        <LoanSummary
          actions={
            <div className="aip-lender">
              <div className="aip-lender-l">
                <span className="aip-photo" role="img" aria-label={`${analyst.name} profile photo`} style={{ backgroundImage: `url(${assetUrl(contactSheet)})` }} />
                <span><b style={{ display: "block", fontSize: 10.5 }}>{analyst.name}</b><small style={{ color: "#64748B", fontSize: 9.5 }}>{analyst.role}</small></span>
              </div>
              <button type="button" className="aip-btn aip-btn--ghost" onClick={() => navigate?.("Messaging")}><i className="ti ti-message" aria-hidden="true" />{isMobile ? "Message" : `Message ${analyst.name.split(" ")[0]}`}</button>
            </div>
          }
        />
      </div>

      <JointApplicants navigate={navigate} />
    </section>
  );
}
