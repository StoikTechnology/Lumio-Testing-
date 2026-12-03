import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { removeDocument } from '../../integrations/lumio/client';
import { useLumioSync } from '../../integrations/lumio/useLumioSync';
import { finishUpload, refreshDocuments, uploadFiles } from '../../screens/documents/documentStore';
import type { Payslip, PayslipFields } from '../../types/journey';
import type { DocumentExtraction, DocumentView } from '../../integrations/lumio/types';

const SAMPLES = ['samples/payslip-sample-1.pdf', 'samples/payslip-sample-2.pdf'];

/** The API's document (with Anika's extraction, done server side) → the journey's payslip record. */
export function payslipFromDocument(doc: DocumentView, file?: { name: string; size: number }): Payslip {
  const x: Partial<DocumentExtraction> = doc.extraction || {};
  return {
    id: doc.documentId, documentId: doc.documentId, fileName: doc.fileName ?? file?.name ?? 'payslip', size: doc.size ?? file?.size,
    uploadedAt: doc.uploadedAt ?? new Date().toISOString(),
    status: x.status || 'pending',
    fields: (x.fields || {}) as PayslipFields, fieldConfidence: x.fieldConfidence,
    confidence: x.confidence ?? 0, warnings: x.warnings || [], missing: x.missing || [], method: x.method || 'anika-ai-service',
  };
}

const failed = (file: File, message: string): Payslip => ({
  id: `${file.name}-${file.size}-${Date.now()}`, fileName: file.name, size: file.size, uploadedAt: new Date().toISOString(),
  status: 'error', fields: {}, confidence: 0, missing: [], method: 'upload-failed', warnings: [message],
});

/**
 * Payslip uploads. Payslips go to the Lumio API, which has the Anika LLM service extract them and
 * cross checks the figures with its rules parser; the extraction (not what the customer declared)
 * feeds income verification. Only payslips are read by Anika: every other document is stored as is.
 */
export function usePayslips() {
  const { state, setField } = useApp();
  const sync = useLumioSync();
  const [busy, setBusy] = useState(false);
  const slips = state.payslips || [];

  const ingest = async (files: File[]) => {
    setBusy(true);
    const results: Payslip[] = [];
    for (const f of files) {
      const { stored, error } = await uploadFiles(state, 'payslips', [f]);
      results.push(...stored.map(d => payslipFromDocument(d, f)));
      if (error) results.push(failed(f, error.message));
    }
    setField('payslips', (prev = []) => [...prev, ...results]);
    if (results.some(r => r.documentId)) setField('uploadedDocs', (prev = {}) => ({ ...prev, payslips: true }));
    if (!results.some(r => r.status === 'pending')) finishUpload('payslips');
    setBusy(false);
  };

  const loadSamples = async () => {
    const files = await Promise.all(SAMPLES.map(async (url) => {
      const blob = await (await fetch(url)).blob();
      return new File([blob], url.split('/').pop() ?? '', { type: 'application/pdf' });
    }));
    await ingest(files);
  };

  // Documents can be removed only before the application is sent (the API answers 409 after that).
  const canRemove = !(sync.submitted || sync.applicationStatus === 'submitted');
  const remove = async (id: string) => {
    const slip = slips.find(p => p.id === id);
    if (slip?.documentId) {
      try { await removeDocument(slip.documentId); } catch { return; }
      void refreshDocuments();
    }
    setField('payslips', (prev = []) => prev.filter(p => p.id !== id));
    if (slips.filter(p => p.documentId && p.id !== id).length === 0) setField('uploadedDocs', (prev = {}) => ({ ...prev, payslips: false }));
  };

  return { slips, busy, ingest, loadSamples, remove, canRemove };
}

