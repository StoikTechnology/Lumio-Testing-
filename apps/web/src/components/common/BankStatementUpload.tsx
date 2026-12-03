import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { AlertCircle, CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Button } from './Button';
import { useApp } from '../../context/AppContext';
import { uploadFiles, useDocuments } from '../../screens/documents/documentStore';
import { shortDate } from '../../utils/dates';
import { cn } from '../../utils/cn';
import './BankStatementUpload.css';

/** The document kind bank statements are stored as (the same as the business bank statements document). */
export const BANK_STATEMENTS_KIND = 'bank_statements';

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

export interface BankStatementUploadProps {
  open: boolean;
  onClose: () => void;
  /** Document kind to store them as (default bank_statements). */
  kind?: string;
}

/**
 * Upload bank statements instead of connecting a bank: PDF files go to the API (POST /documents) and
 * are stored with the application for our team to check. Nothing is read automatically.
 */
export function BankStatementUpload({ open, onClose, kind = BANK_STATEMENTS_KIND }: BankStatementUploadProps) {
  const { state } = useApp();
  const { docs, uploads } = useDocuments();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const progress = uploads[kind];
  const busy = progress?.phase === 'uploading' || progress?.phase === 'checking';
  const saved = (docs ?? []).filter(d => d.kind === kind);

  const add = (list: FileList | null | undefined) => {
    const incoming = Array.from(list ?? []);
    if (!incoming.length) return;
    const pdfs = incoming.filter(isPdf);
    setError(pdfs.length < incoming.length ? 'We can only accept PDF statements. Download them from your internet banking as PDFs.' : '');
    setFiles(prev => [...prev, ...pdfs].filter((f, i, all) => all.findIndex(x => x.name === f.name && x.size === f.size) === i));
  };

  const upload = async () => {
    if (!files.length) { setError('Choose at least 1 PDF statement to upload.'); return; }
    const { error: failed } = await uploadFiles(state, kind, files);
    if (!failed) setFiles([]);
  };

  const close = () => { setFiles([]); setError(''); onClose(); };

  return (
    <Sheet
      open={open}
      onClose={close}
      className="bsu-sheet"
      title="Upload your bank statements"
      description="At least 3 months of statements for each account your income is paid into, as PDF files."
      footer={
        <div className="bsu-footer">
          <Button variant="ghost" onClick={close}>{saved.length ? 'Done' : 'Cancel'}</Button>
          <Button icon={Upload} onClick={() => void upload()} loading={busy} className="bsu-upload">Upload statements</Button>
        </div>
      }
    >
      <div
        className={cn('bsu-dropzone', dragOver && 'drag-over')}
        onDragOver={(e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragOver(false); add(e.dataTransfer.files); }}
      >
        <Upload size={22} className="bsu-drop-icon" aria-hidden="true" />
        <div className="bsu-drop-title">Drop PDF statements here, or choose them</div>
        <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>Choose files</Button>
        <input
          ref={inputRef} type="file" accept=".pdf,application/pdf" multiple hidden aria-label="Choose PDF bank statements"
          onChange={(e: ChangeEvent<HTMLInputElement>) => { add(e.target.files); e.target.value = ''; }}
        />
      </div>

      {files.length > 0 && (
        <ul className="bsu-file-list" aria-label="Statements to upload">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}`} className="bsu-file-item">
              <FileText size={14} aria-hidden="true" />
              <span className="bsu-file-name">{f.name}</span>
              <span className="bsu-file-meta">{Math.max(1, Math.round(f.size / 1024))} KB</span>
              <button type="button" className="bsu-file-remove" onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="status" aria-live="polite">
        {progress && progress.phase !== 'error' && (
          <div className={cn('bsu-progress', progress.phase === 'done' && 'done')}>
            {progress.phase === 'done' ? <CheckCircle2 size={15} aria-hidden="true" /> : <Loader2 size={15} className="bsu-spin" aria-hidden="true" />}
            {progress.phase === 'uploading' ? `Uploading ${progress.fileName}…` : progress.phase === 'checking' ? `Checking ${progress.fileName} is saved…` : 'Your statements are saved with your application.'}
          </div>
        )}
      </div>
      {(error || progress?.phase === 'error') && (
        <div className="bsu-error" role="alert"><AlertCircle size={14} aria-hidden="true" />{error || progress?.message}</div>
      )}

      {saved.length > 0 && (
        <div className="bsu-saved">
          <div className="bsu-saved-title">Saved with your application</div>
          <ul className="bsu-file-list">
            {saved.map(d => (
              <li key={d.documentId} className="bsu-file-item">
                <FileText size={14} aria-hidden="true" />
                <span className="bsu-file-name">{d.fileName ?? 'Statement'}</span>
                {d.uploadedAt && <span className="bsu-file-meta">{shortDate(d.uploadedAt)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
