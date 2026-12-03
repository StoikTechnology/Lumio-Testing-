import { useMemo, useState } from 'react';
import { Upload, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { Sheet } from '../components/ui/Sheet';
import { useMediaQuery } from '../components/ui/useMediaQuery';
import { Icon } from '../components/common/Icon';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { AnikaPanel } from '../components/common/AnikaPanel';
import { Button, BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { useGuardedContinue } from '../components/common/useGuardedContinue';
import { getStep } from '../constants/screens';
import { PayslipResults } from '../components/feature/PayslipExtraction';
import { DocumentUploadPanel } from './documents/DocumentUploadPanel';
import { storedKinds, takeDocumentFocus, useDocuments } from './documents/documentStore';
import { allDocs as flatten, buildDocGroups, documentProgress, getDocUploadKey } from './documents/requiredDocs';
import type { DocItem, DocStatus } from './documents/requiredDocs';
import type { UploadProgress } from './documents/documentStore';
import type { MissingItem } from '../validations/screenRequirements';
import { cn } from '../utils/cn';
import './DocumentsUploadScreen.css';

/** Plain status text with an icon: not a pill, so it doesn't look like a button (AM-6). */
const STATUS: Record<DocStatus, { label: string; icon: string; cls: string }> = {
  verified:    { label: 'Checked',      icon: 'CheckCircle2', cls: 'verified' },
  uploaded:    { label: 'Uploaded',     icon: 'CheckCircle2', cls: 'uploaded' },
  review:      { label: 'Needs review', icon: 'AlertCircle',  cls: 'review' },
  not_started: { label: 'Not uploaded', icon: 'Circle',       cls: 'not-started' },
};
const PHASE: Record<UploadProgress['phase'], { label: string; cls: string } | undefined> = {
  uploading: { label: 'Uploading…', cls: 'busy' },
  checking:  { label: 'Checking…',  cls: 'busy' },
  error:     { label: "Couldn't upload", cls: 'error' },
  done:      undefined,
};

function DocStatusText({ doc, progress }: { doc: DocItem; progress: UploadProgress | undefined }) {
  const phase = progress ? PHASE[progress.phase] : undefined;
  if (phase) return <span className={cn('doc-status', phase.cls)}>{phase.label}</span>;
  const s = STATUS[doc.status];
  return (
    <span className={cn('doc-status', s.cls)}>
      <Icon name={s.icon} size={13} strokeWidth={2} />
      {s.label}
    </span>
  );
}

function DocumentCard({ doc, selected, progress, onClick }: { doc: DocItem; selected: boolean; progress: UploadProgress | undefined; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-doc={doc.id}
      className={cn('doc-upload-card', `status-${doc.status.replace('_', '-')}`, selected && 'selected')}
    >
      <div className="doc-card-inner">
        <div className="doc-card-icon-wrap"><Icon name={doc.icon} size={19} /></div>
        <div className="doc-card-body">
          <div className="doc-card-head">
            <div className="doc-card-text">
              <div className="doc-card-title">{doc.title}</div>
              <div className="doc-card-sub">{doc.subtitle}</div>
            </div>
            <Icon name="ChevronRight" size={15} className="doc-card-chevron" />
          </div>
          <div className="doc-card-meta">
            <DocStatusText doc={doc} progress={progress} />
            <span className="doc-card-dot" aria-hidden="true">·</span>
            <span className="doc-req">{doc.required ? 'Required' : 'Optional'}</span>
          </div>
        </div>
      </div>
    </button>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export function DocumentsUploadScreen() {
  const { state, assessment, next, prev } = useApp();
  const { docs, uploads } = useDocuments();
  const narrow = useMediaQuery('(max-width: 899px)');
  // The Dashboard can open a particular document (its "Upload" links).
  const [focusOnArrival] = useState(takeDocumentFocus);
  const [selectedId, setSelectedId] = useState<string | null>(focusOnArrival);
  const [sheetId, setSheetId] = useState<string | null>(narrow ? focusOnArrival : null);

  const stored = useMemo(() => storedKinds(docs), [docs]);
  const groups = useMemo(() => buildDocGroups(state, assessment, stored), [state, assessment, stored]);
  const docList = useMemo(() => flatten(groups), [groups]);
  const progress = useMemo(() => documentProgress(groups), [groups]);

  const selectedDoc = docList.find((d) => d.id === selectedId) ?? docList[0];
  const sheetDoc = docList.find((d) => d.id === sheetId) ?? null;

  const requiresRentalDocs = state.livingStatus === 'rent---agent' || state.livingStatus === 'rent---private';
  const visaDoc = docList.find(d => d.id === 'visa_document');
  const visaUploaded = !!visaDoc && visaDoc.status !== 'not_started';
  const hasIncomeTypes = (state.incomeTypes ?? []).length > 0;

  // Lenders can't assess a visa holder without proof of their visa; everything else can follow from the dashboard.
  const missing: MissingItem[] = visaDoc && !visaUploaded ? [{ label: 'Upload your visa document', target: '[data-doc="visa_document"]' }] : [];
  const guard = useGuardedContinue(missing, next);

  const openDoc = (doc: DocItem) => {
    setSelectedId(doc.id);
    if (narrow) setSheetId(doc.id);
  };

  const cards = (list: DocItem[]) => (
    <div className="doc-group-cards">
      {list.map((doc) => (
        <DocumentCard key={doc.id} doc={doc} selected={!narrow && doc.id === selectedDoc?.id} progress={uploads[getDocUploadKey(doc)]} onClick={() => openDoc(doc)} />
      ))}
    </div>
  );

  return (
    <div className="screen-enter">
      <ScreenHeader
        eyebrow={`Step ${getStep('documentsupload')} · Upload documents`}
        title="Upload your"
        titleGradient="documents"
        sub={
          <>
            <span className="sh-sub-row">
              <Upload size={13} className="sh-ico" />
              <span>Take a photo or upload a PDF or image. Each file is saved securely with your application.</span>
            </span>
            <span className="sh-sub-row">
              <Sparkles size={13} className="sh-ico" />
              <span>Anika reads your payslips. Our team checks everything else.</span>
            </span>
          </>
        }
      />

      <AnikaPanel
        message="Start with the required documents. I’ll read your payslips and check them against the income you told us."
        thinkingMs={400}
      />

      {/* ── Document progress (the same rule as the Dashboard) ── */}
      <div className="doc-progress-card">
        <div className="doc-progress-row">
          <span className="doc-progress-label">
            {progress.done} of {progress.total} required documents uploaded
          </span>
          <span className="doc-progress-pct">{progress.pct}%</span>
        </div>
        <div className="doc-progress-track" role="progressbar" aria-label="Required documents uploaded" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
          <motion.div className="doc-progress-fill" animate={{ width: `${progress.pct}%` }} transition={{ duration: 0.45, ease: 'easeOut' }} />
        </div>
        {progress.outstanding.length > 0 && (
          <p className="doc-progress-note">You can add the rest from your dashboard.</p>
        )}
      </div>

      {!hasIncomeTypes && state.loanUse !== 'business' && (
        <div className="doc-income-banner">
          <Icon name="Info" size={15} className="doc-income-banner-icon" />
          <div>
            <div className="doc-income-banner-title">Income documents will appear here</div>
            <div className="doc-income-banner-desc">
              Go back to the Income step and choose your income sources. We’ll then list the documents you need.
            </div>
          </div>
        </div>
      )}

      {visaDoc && (
        <div className={cn('rental-docs-notice', visaUploaded && 'rental-docs-notice--done')}>
          <Icon name="Plane" size={15} className="rental-docs-notice-icon" />
          <div>
            <div className="rental-docs-notice-title">Visa documents needed</div>
            <div className="rental-docs-notice-desc">
              {visaUploaded
                ? 'Your visa document is uploaded.'
                : 'Lenders need proof of your current visa. Upload your grant letter, eVisa confirmation or visa label before you continue.'}
            </div>
          </div>
        </div>
      )}

      {requiresRentalDocs && (
        <div className="rental-docs-notice">
          <Icon name="Home" size={15} className="rental-docs-notice-icon" />
          <div>
            <div className="rental-docs-notice-title">Rental documents needed</div>
            <div className="rental-docs-notice-desc">
              Because you rent, lenders need proof of your rent. Upload your lease agreement. You can also add rent receipts or a rental ledger from your agent.
            </div>
          </div>
        </div>
      )}

      {/* ── Document list + upload panel ── */}
      <div className="doc-main-grid">
        <div className="doc-list-col">
          {[...groups.entries()].map(([label, group]) => (
            <section key={label} className="doc-group-section" aria-label={label}>
              <div className="doc-group-header">
                <div className="doc-group-header-left">
                  <div className="doc-group-icon"><Icon name={group.icon} size={13} /></div>
                  <h2 className="doc-group-title">{label}</h2>
                </div>
                <span className="doc-group-count">{group.docs.length} {group.docs.length === 1 ? 'document' : 'documents'}</span>
              </div>
              {label === 'Income documents' && <p className="doc-group-helper">These are based on the income sources you chose.</p>}
              {group.incomeSections ? (
                <div className="doc-income-sections">
                  {group.incomeSections.map((section) => (
                    <div key={section.id} className="doc-income-section">
                      <div className="doc-income-section-head">
                        <div className="doc-income-section-title">
                          <span className="doc-income-section-icon"><Icon name={section.icon} size={12} /></span>
                          <span>{section.label}</span>
                        </div>
                      </div>
                      {cards(section.docs)}
                    </div>
                  ))}
                </div>
              ) : cards(group.docs)}
            </section>
          ))}

          <PayslipResults />
        </div>

        {!narrow && selectedDoc && (
          <aside className="doc-preview-panel" aria-label="Upload the selected document">
            <DocumentUploadPanel key={selectedDoc.id} doc={selectedDoc} docs={docs} uploads={uploads} layout="aside" />
          </aside>
        )}
      </div>

      <BtnRow missing={guard.missing} blockedAt={guard.blockedAt}>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        <BtnPrimary onClick={guard.onContinue}>Continue →</BtnPrimary>
      </BtnRow>

      {/* Phone and tablet: the same panel in the shared Sheet (portalled, never trapped: DS-2 / AM-4). */}
      <Sheet
        open={narrow && !!sheetDoc}
        onClose={() => setSheetId(null)}
        className="doc-sheet"
        title={sheetDoc?.title}
        description={sheetDoc?.subtitle}
        footer={<Button variant="secondary" block onClick={() => setSheetId(null)}>Done</Button>}
      >
        {sheetDoc && <DocumentUploadPanel key={sheetDoc.id} doc={sheetDoc} docs={docs} uploads={uploads} layout="sheet" />}
      </Sheet>
    </div>
  );
}
