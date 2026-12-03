/**
 * Joint-application logic: progress, application stage and partner reminders.
 *
 * Pure functions so the same rules can run in the browser (to show what is allowed)
 * and on the server (to enforce it). In production the server is the authority:
 * POST /applications/:id/applicants/:applicantId/reminders re-checks every rule below
 * before the Notification Orchestrator sends anything.
 */
import type { Applicant, ApplicantTask } from "./applicationData";
import { APPLICATION_STAGES } from "./applicationData";
import { memberStorage } from "@/shared/member/memberData";

export type ReminderChannel = "in_app" | "sms" | "email";

export interface ReminderLogEntry {
  sentAt: string; // ISO
  channel: ReminderChannel;
  scheduledFor?: string; // ISO, when held for quiet hours
  note?: string;
}

export const REMINDER_RULES = {
  cooldownHours: 24,
  maxPerSevenDays: 3,
  quietStartHour: 20, // 8 pm in the partner's time zone
  quietEndHour: 8, // 8 am
  noteMaxLength: 160,
};

export function applicantProgress(applicant: Applicant) {
  const total = applicant.tasks.length;
  const done = applicant.tasks.filter((t) => t.status === "done").length;
  const outstanding = applicant.tasks.filter((t) => t.status !== "done");
  const next: ApplicantTask | undefined =
    applicant.tasks.find((t) => t.status === "in_progress") ?? applicant.tasks.find((t) => t.status === "not_started");
  const submitted = Boolean(applicant.submittedAt);
  const state: "submitted" | "in_progress" | "not_started" = submitted
    ? "submitted"
    : done > 0 || applicant.tasks.some((t) => t.status === "in_progress")
      ? "in_progress"
      : "not_started";
  return { total, done, outstanding, next, submitted, state, percent: Math.round((done / total) * 100) };
}

/** Where the joint application sits. It cannot leave stage 0 until every applicant has submitted. */
export function applicationStage(applicants: Applicant[], lumioStage = 1) {
  const waitingOn = applicants.filter((a) => !a.submittedAt);
  const index = waitingOn.length ? 0 : Math.max(1, lumioStage);
  return {
    index,
    label: APPLICATION_STAGES[index],
    waitingOn,
    blocked: waitingOn.length > 0,
  };
}

function hourIn(timeZone: string, at: Date) {
  return Number(new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone }).format(at));
}

/** Next 8 am in the partner's zone, as an absolute time. Brisbane has no DST, so a fixed offset is safe there. */
function nextQuietEnd(at: Date, timeZone: string) {
  const hour = hourIn(timeZone, at);
  const hoursUntil = hour >= REMINDER_RULES.quietStartHour ? 24 - hour + REMINDER_RULES.quietEndHour : REMINDER_RULES.quietEndHour - hour;
  const d = new Date(at.getTime() + hoursUntil * 3600_000);
  d.setMinutes(0, 0, 0);
  return d;
}

export interface ReminderDecision {
  allowed: boolean;
  reason?: string;
  /** SMS and email inside quiet hours are queued, not sent. */
  scheduledFor?: Date;
  nextAllowedAt?: Date;
  sentInLastWeek: number;
}

export function canSendReminder(partner: Applicant, log: ReminderLogEntry[], channel: ReminderChannel, now = new Date()): ReminderDecision {
  const weekAgo = now.getTime() - 7 * 24 * 3600_000;
  const recent = log.filter((r) => new Date(r.sentAt).getTime() >= weekAgo);
  const base = { sentInLastWeek: recent.length };

  if (partner.submittedAt) return { ...base, allowed: false, reason: `${partner.firstName} has already submitted.` };
  if (!partner.acceptsReminders) return { ...base, allowed: false, reason: `${partner.firstName} has turned off reminders from co-applicants.` };
  if (channel === "sms" && !partner.maskedMobile) return { ...base, allowed: false, reason: "No mobile number on file for SMS." };
  if (channel === "email" && !partner.maskedEmail) return { ...base, allowed: false, reason: "No email address on file." };

  const last = log.length ? new Date(log[log.length - 1].sentAt) : undefined;
  if (last) {
    const nextAllowedAt = new Date(last.getTime() + REMINDER_RULES.cooldownHours * 3600_000);
    if (now < nextAllowedAt) return { ...base, allowed: false, nextAllowedAt, reason: "You can send one reminder every 24 hours." };
  }
  if (recent.length >= REMINDER_RULES.maxPerSevenDays) {
    return { ...base, allowed: false, reason: `You've sent ${REMINDER_RULES.maxPerSevenDays} reminders this week. Your analyst can follow up instead.` };
  }

  const hour = hourIn(partner.timeZone, now);
  const quiet = hour >= REMINDER_RULES.quietStartHour || hour < REMINDER_RULES.quietEndHour;
  if (quiet && channel !== "in_app") return { ...base, allowed: true, scheduledFor: nextQuietEnd(now, partner.timeZone) };
  return { ...base, allowed: true };
}

/** Message body. Lists step names only, never the sender's or partner's figures. */
export function buildReminderMessage(sender: Applicant, partner: Applicant, applicationId: string, note?: string) {
  const { outstanding } = applicantProgress(partner);
  const steps = outstanding.map((t) => t.label.toLowerCase());
  const list = steps.length <= 2 ? steps.join(" and ") : `${steps.slice(0, -1).join(", ")} and ${steps.at(-1)}`;
  const lines = [
    `Hi ${partner.firstName}, ${sender.firstName} has sent you a reminder about your joint car loan application (${applicationId}).`,
    `${outstanding.length} step${outstanding.length === 1 ? "" : "s"} left: ${list}.`,
  ];
  if (note?.trim()) lines.push(`${sender.firstName} says: "${note.trim()}"`);
  lines.push("Sign in to your Lumio dashboard to continue. Lumio will never ask for your password by SMS or email.");
  return lines.join("\n\n");
}

const LOG_KEY = (applicationId: string, partnerId: string) => `lumio:reminders:${applicationId}:${partnerId}`;

/** Demo persistence only. Production reads the log from the API so it is the same on every device. */
export function readReminderLog(applicationId: string, partnerId: string): ReminderLogEntry[] {
  try {
    const raw = memberStorage().getItem(LOG_KEY(applicationId, partnerId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendReminderLog(applicationId: string, partnerId: string, entry: ReminderLogEntry) {
  const next = [...readReminderLog(applicationId, partnerId), entry];
  try {
    memberStorage().setItem(LOG_KEY(applicationId, partnerId), JSON.stringify(next));
  } catch {
    // Storage unavailable: the reminder still shows for this visit.
  }
  return next;
}

export function relativeTime(iso: string, now = new Date()) {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

export function formatDateTime(d: Date | string, timeZone = "Australia/Brisbane") {
  return new Date(d).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone });
}
