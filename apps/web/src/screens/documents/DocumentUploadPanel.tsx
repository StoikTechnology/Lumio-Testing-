import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { Camera, CheckCircle2, AlertCircle, FlaskConical, Loader2, Upload } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Icon } from '../../components/common/Icon';
import { useMediaQuery } from '../../components/ui/useMediaQuery';
import { IS_DEMO } from '../../constants/env';
import { useApp } from '../../context/AppContext';
import { usePayslips } from '../../components/feature/usePayslips';
import { shortDate } from '../../utils/dates';
import { cn } from '../../utils/cn';
import { uploadFiles } from './documentStore';
import type { UploadProgress } from './documentStore';
import { docOwner, getDocUploadKey } from './requiredDocs';
import type { DocItem } from './requiredDocs';
import type { DocumentView } from '../../integrations/lumio/types';

/** File types the API accepts (services/api/app/services/document_rules.py ALLOWED). */
const ACCEPT = 'application/pdf,.pdf,image/jpeg,image/png,image/heic,.heic';
const PAYSLIP_ACCEPT = `${ACCEPT},.txt,text/plain`;

const PHASE_TEXT: Record<UploadProgress['phase'], (p: UploadProgress, payslip: boolean) => string> = {
  uploading: p => `Uploading ${p.fileName}…`,
  checking: (p, payslip) => (payslip ? `Anika is reading ${p.fileName}…` : `Checking ${p.fileName} is saved…`),
  done: p => `${p.fileName} is saved with your application.`,
  error: p => p.message ?? "We couldn't upload this file. Try again.",
};

export interface DocumentUploadPanelProps {
  doc: DocItem;
  docs: DocumentView[] | null;
  uploads: Record<string, UploadProgress | undefined>;
  /** aside: the desktop panel beside the list (with its own heading) · sheet: inside the phone Sheet. */
  layout: 'aside' | 'sheet';
}

/**
 * Upload one document: take a photo or choose a file, and see it go from uploading to checking to
 * saved. Every file goes to the API; only payslips are read by Anika.
 */
export function DocumentUploadPanel({ doc, docs, uploads, layout }: DocumentUploadPanelProps) {
  const { state } = useApp();
  const payslips = usePayslips();
  const coarse = useMediaQuery('(pointer: coarse)');
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const isPayslip = doc.id === 'payslips';
  const kind = getDocUploadKey(doc);
  const progress = uploads[kind];
  const busy = progress?.phase === 'uploading' || (isPayslip && payslips.busy);
  const saved = (docs ?? []).filter(d => d.kind === kind);

  const send = (files: File[]) => {
    if (!files.length || busy) return;
    if (isPayslip) void payslips.ingest(files);
    else void uploadFiles(state, kind, files, docOwner(doc));
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    send([...e.dataTransfer.files]);
  };

  return (
    <div className={cn('dup', `dup--${layout}`)} data-doc-panel={doc.id}>
      {layout === 'aside' && (
        <div className="doc-preview-head">
          <div className="doc-preview-head-text">
            <div className="doc-preview-eyebrow">Selected document</div>
            <h2 className="doc-preview-title">{doc.title}</h2>
            <div className="doc-preview-sub">{doc.subtitle}</div>
          </div>
          <div className="doc-preview-icon-wrap" aria-hidden="true"><Icon name={doc.icon} size={22} /></div>
        </div>
      )}

      <div
        className={cn('doc-preview-dropzone', dragOver && 'doc-preview-dropzone--over')}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <div className="doc-preview-drop-title">{coarse ? 'Take a photo or choose a file' : 'Drop a file here or choose one'}</div>
        <div className="doc-preview-drop-desc">
          {isPayslip
            ? 'Upload your 2 most recent payslips. PDFs work best. Anika reads your employer, how often you’re paid and your pay, then checks it against the income you told us.'
            : 'PDF, JPG, PNG or HEIC, up to 10 MB. We store it securely with your application and our team checks it.'}
        </div>
        <div className="doc-preview-actions">
          {coarse && (
            <Button variant="secondary" icon={Camera} onClick={() => photoRef.current?.click()} disabled={busy}>
              Take a photo
            </Button>
          )}
          <Button variant="secondary" icon={Upload} className="dup-choose" onClick={() => fileRef.current?.click()} disabled={busy}>
            {isPayslip ? 'Upload payslips' : 'Choose a file'}
          </Button>
          {isPayslip && IS_DEMO && (
            <Button variant="ghost" icon={FlaskConical} onClick={() => void payslips.loadSamples()} disabled={busy}>
              Try sample payslips
            </Button>
          )}
        </div>
        <input
          ref={fileRef} type="file" hidden multiple={isPayslip} accept={isPayslip ? PAYSLIP_ACCEPT : ACCEPT}
          aria-label={`Choose a file for ${doc.title}`}
          onChange={(e) => { send([...(e.target.files ?? [])]); e.target.value = ''; }}
        />
        <input
          ref={photoRef} type="file" hidden accept="image/*" capture="environment"
          aria-label={`Take a photo of ${doc.title}`}
          onChange={(e) => { send([...(e.target.files ?? [])]); e.target.value = ''; }}
        />
      </div>

      <div className="dup-status" role="status" aria-live="polite">
        {progress && (
          <div className={cn('dup-progress', `dup-progress--${progress.phase}`)}>
            {progress.phase === 'done' ? <CheckCircle2 size={15} aria-hidden="true" />
              : progress.phase === 'error' ? <AlertCircle size={15} aria-hidden="true" />
              : <Loader2 size={15} className="dup-spin" aria-hidden="true" />}
            <span>{PHASE_TEXT[progress.phase](progress, isPayslip)}</span>
          </div>
        )}
      </div>

      {saved.length > 0 && (
        <div className="dup-saved">
          <div className="dup-saved-title">Saved with your application</div>
          <ul className="dup-saved-list">
            {saved.map(d => (
              <li key={d.documentId}>
                <Icon name="FileText" size={14} />
                <span className="dup-saved-name">{d.fileName ?? 'Document'}</span>
                {d.uploadedAt && <span className="dup-saved-date">{shortDate(d.uploadedAt)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!isPayslip && doc.extracted.length > 0 && (
        <div className="doc-preview-extracts">
          <div className="doc-preview-extracts-title">What lenders look for</div>
          <ul className="dup-extracts">
            {doc.extracted.map(item => (
              <li key={item}><Icon name="Check" size={12} strokeWidth={2.5} />{item}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="doc-preview-security">
        <Icon name="Lock" size={14} className="doc-security-icon" />
        <div>
          <div className="doc-security-title">Stored securely</div>
          <div className="doc-security-desc">Your files are encrypted and kept with your application record.</div>
        </div>
      </div>
    </div>
  );
}
