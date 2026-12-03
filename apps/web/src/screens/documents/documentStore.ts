/**
 * The application's documents as the API holds them (GET /v1/applications/{id}/documents), shared by
 * Upload documents, Verification status and the Dashboard, plus each document's upload progress:
 *
 *   uploading  the file is on its way to the API
 *   checking   the API has it; we're confirming it's stored on your application (a payslip: Anika is
 *              still reading it)
 *   done       stored (and read, for a payslip)
 *   error      the upload failed; the message says what to do
 *
 * Every document is uploaded to the API. Only payslips are read by Anika (the LLM service, server side);
 * every other kind is stored with the application and listed here.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { listDocuments, uploadDocument } from '../../integrations/lumio/client';
import type { DocumentView } from '../../integrations/lumio/types';
import type { JourneyState } from '../../types/journey';

export type UploadPhase = 'uploading' | 'checking' | 'done' | 'error';

export interface UploadProgress {
  phase: UploadPhase;
  fileName: string;
  message?: string;
}

interface DocSnapshot {
  /** null until the first list has loaded (or there's no application yet). */
  docs: DocumentView[] | null;
  /** Upload progress by document kind (the newest file for that kind). */
  uploads: Record<string, UploadProgress | undefined>;
}

let snap: DocSnapshot = { docs: null, uploads: {} };
const listeners = new Set<() => void>();
const set = (next: Partial<DocSnapshot>) => { snap = { ...snap, ...next }; listeners.forEach(fn => fn()); };
const setUpload = (kind: string, p: UploadProgress | undefined) => set({ uploads: { ...snap.uploads, [kind]: p } });

let loading: Promise<void> | null = null;

/** Reload the list from the API (errors keep the last list: the screens still work offline). */
export function refreshDocuments(): Promise<void> {
  loading ??= listDocuments()
    .then(docs => set({ docs }))
    .catch(() => undefined)
    .finally(() => { loading = null; });
  return loading;
}

const ERROR_FALLBACK = "We couldn't upload this file. Check your connection and try again.";

export interface UploadResult {
  stored: DocumentView[];
  /** Why the upload stopped (the file it stopped at is in the progress for that kind). */
  error?: { fileName: string; message: string };
}

/**
 * Upload files for one document kind, one after another; stops at the first failure.
 * `owner` is 'partner' for a partner's documents, so they never count as the applicant's own.
 */
export async function uploadFiles(st: JourneyState, kind: string, files: File[], owner: 'primary' | 'partner' = 'primary'): Promise<UploadResult> {
  const stored: DocumentView[] = [];
  for (const file of files) {
    setUpload(kind, { phase: 'uploading', fileName: file.name });
    try {
      stored.push(await uploadDocument(st, file, kind, owner));
    } catch (e) {
      const message = (e as Error).message || ERROR_FALLBACK;
      setUpload(kind, { phase: 'error', fileName: file.name, message });
      return { stored, error: { fileName: file.name, message } };
    }
    setUpload(kind, { phase: 'checking', fileName: file.name });
    await refreshDocuments();
    const listed = stored.every(d => snap.docs?.some(x => x.documentId === d.documentId));
    const pending = stored.some(d => d.extraction?.status === 'pending');
    setUpload(kind, listed
      ? { phase: pending ? 'checking' : 'done', fileName: file.name }
      : { phase: 'error', fileName: file.name, message: "We couldn't confirm your file was saved. Try uploading it again." });
  }
  return { stored };
}

/** Mark a kind's upload as finished (a payslip Anika has now read). */
export function finishUpload(kind: string): void {
  const p = snap.uploads[kind];
  if (p && p.phase === 'checking') setUpload(kind, { ...p, phase: 'done' });
}

/* ── Dashboard → Upload documents: open a particular document ──────── */
let focusId: string | null = null;
export const focusDocument = (id: string | null): void => { focusId = id; };
/** The document the Dashboard asked to open (read once). */
export const takeDocumentFocus = (): string | null => { const id = focusId; focusId = null; return id; };

/** The document kinds the API has stored for this application. */
export function storedKinds(docs: DocumentView[] | null): Set<string> {
  return new Set((docs ?? []).map(d => d.kind));
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const getSnapshot = () => snap;

/** The application's documents and upload progress; loads the list once per mount. */
export function useDocuments(): DocSnapshot {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => { void refreshDocuments(); }, []);
  return s;
}
