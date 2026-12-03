/**
 * DIRECTOR / JOINT-APPLICANT INVITE — presentation helpers.
 * ─────────────────────────────────────────────────────────────────────────────
 * Invites are issued by the Lumio API (POST /v1/applications/{id}/parties): it mints
 * the token, emails the private link, SMSes the one-time code and reports each
 * person's status only (integrations/lumio/client.ts inviteParty / refreshStatus).
 * The applicant never sees another person's answers.
 */

export interface StatusMeta {
  label: string;
  tone: 'muted' | 'info' | 'warn' | 'ok';
}

export const maskEmail = (e = ''): string => e.replace(/^(.).*?(@.*)$/, (_: string, a: string, b: string) => `${a}•••${b}`);
export const maskMobile = (m = ''): string => { const d = m.replace(/\D/g, ''); return d.length >= 4 ? `•••• ••• ${d.slice(-3)}` : ''; };

export const STATUS_META: Record<'not_sent' | 'not_started' | 'invited' | 'opened' | 'in_progress' | 'completed', StatusMeta> & Partial<Record<string, StatusMeta>> = {
  not_sent:    { label: 'Not invited',  tone: 'muted' },
  not_started: { label: 'Not started',  tone: 'muted' },
  invited:     { label: 'Link sent',    tone: 'info' },
  opened:      { label: 'Opened',       tone: 'info' },
  in_progress: { label: 'In progress',  tone: 'warn' },
  completed:   { label: 'Completed',    tone: 'ok' },
};
