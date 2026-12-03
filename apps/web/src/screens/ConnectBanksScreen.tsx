import { useCallback, useEffect, useState } from 'react';
import { Landmark, Lock, Sparkles, CheckCircle2, Info, FileText, Loader2, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ScreenHeader } from '../components/common/ScreenHeader';
import { Button, BtnPrimary, BtnGhost, BtnRow } from '../components/common/Button';
import { useGuardedContinue } from '../components/common/useGuardedContinue';
import { Card, CardTitle } from '../components/common/Card';
import { ChoiceCard, ChoiceGrid } from '../components/forms/ChoiceCard';
import { CheckItem } from '../components/forms/FormField';
import { Modal } from '../components/ui/Sheet';
import { BankStatementUpload } from '../components/common/BankStatementUpload';
import { getStep } from '../constants/screens';
import { bankConnection, connectBank, disconnectBank } from '../integrations/lumio/client';
import type { BankConnectionView } from '../integrations/lumio/types';
import type { MissingItem } from '../validations/screenRequirements';
import { useDocuments } from './documents/documentStore';
import './ConnectBanksScreen.css';

const MONTHS = [
  { n: 3, desc: 'The least most lenders accept' },
  { n: 6, desc: 'Recommended for most personal and car loans' },
  { n: 12, desc: 'If you’re self employed or your income varies' },
];
const POLL_MS = 3000;

const longDate = (iso: string | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
};

/**
 * Connect your bank (AM-3, AM-9): one screen driven by the global Continue bar. The API talks to the
 * open banking provider (BANK_PROVIDER); only the provider's answer changes the bank data lenders see.
 * Connecting is optional: "Do this later" moves on, and it can be done from the dashboard.
 */
export function ConnectBanksScreen() {
  const { state, updateState, next, prev } = useApp();
  const { docs } = useDocuments();
  const [view, setView] = useState<BankConnectionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [months, setMonths] = useState(6);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [statementsOpen, setStatementsOpen] = useState(false);

  const statementsKind = state.loanUse === 'business' ? 'biz_bank_statements' : 'bank_statements';
  const statements = (docs ?? []).filter(d => d.kind === statementsKind);

  const apply = useCallback((v: BankConnectionView | null) => {
    setView(v);
    if (!v) return;
    // A display copy for the journey (the API ignores it: the engines use the provider's verified data).
    const connected = v.status === 'connected';
    updateState({
      bankConnected: connected,
      selectedBank: connected ? v.institutions[0]?.id ?? null : null,
      bankConnectionSummary: connected ? v.institutions.map(i => i.name).join(' · ') || null : null,
    });
  }, [updateState]);

  const load = useCallback(() => {
    bankConnection().then(apply).catch((e: Error) => setLoadError(e.message));
  }, [apply]);
  useEffect(load, [load]);

  // A real provider: the customer approves on the provider's page; keep checking until it's done.
  useEffect(() => {
    if (view?.status !== 'pending') return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [view?.status, load]);

  const connected = view?.status === 'connected';
  const pending = view?.status === 'pending';
  const simulated = !!view?.provider.simulated;

  const missing: MissingItem[] = connected || pending ? [] : [
    ...(chosen.length ? [] : [{ label: 'Choose your bank', target: '[data-req="banks"]' }]),
    ...(consent ? [] : [{ label: 'Tick the box to agree to share your bank data', target: '[data-req="bank-consent"]' }]),
  ];

  const connect = async () => {
    setBusy(true); setError(null);
    try {
      const v = await connectBank(state, chosen, months, consent);
      apply(v);
      if (v.status === 'pending' && v.redirectUrl) window.open(v.redirectUrl, '_blank', 'noopener');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const guard = useGuardedContinue(missing, () => { void connect(); });

  const disconnect = async () => {
    setBusy(true); setError(null);
    try { apply(await disconnectBank()); setConsent(false); setChosen([]); } catch (e) { setError((e as Error).message); } finally { setBusy(false); setConfirmOff(false); }
  };

  const toggle = (id: string) => setChosen(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  const done = connected || statements.length > 0;

  return (
    <div className="screen-enter cb-screen">
      <ScreenHeader
        eyebrow={`Step ${getStep('connectbanks')} · Connect your bank`}
        title="Connect your"
        titleGradient="bank"
        sub={
          <>
            <span className="sh-sub-row"><Landmark size={13} className="sh-ico" /><span>Share your bank transactions securely instead of uploading statements. It’s optional.</span></span>
            <span className="sh-sub-row"><Sparkles size={13} className="sh-ico" /><span>Lenders use them to check your income, regular payments and spending.</span></span>
          </>
        }
      />

      {simulated && (
        <div className="cb-simulated" role="note">
          <Info size={15} aria-hidden="true" />
          <div>
            <strong>Simulated bank connection</strong>
            <span> This preview doesn’t contact your bank and no bank data is shared. Connecting marks your bank as connected so you can try the next steps.</span>
          </div>
        </div>
      )}

      {loadError && !view && <div className="cb-error" role="alert">{loadError}</div>}
      {!view && !loadError && <p className="cb-muted" role="status"><Loader2 size={14} className="cb-spin" aria-hidden="true" /> Checking your bank connection…</p>}

      {connected && view && (
        <Card className="cb-connected">
          <div className="cb-connected-row">
            <CheckCircle2 size={22} className="cb-connected-icon" aria-hidden="true" />
            <div className="cb-connected-body">
              <h2 className="cb-connected-title">Your bank is connected</h2>
              <p className="cb-muted">
                {view.institutions.length ? view.institutions.map(i => i.name).join(', ') : 'Verified by our team'}
                {view.months ? ` · ${view.months} months of transactions` : ''}
                {longDate(view.connectedAt) ? ` · since ${longDate(view.connectedAt)}` : ''}
              </p>
            </div>
            <Button variant="secondary" size="sm" className="cb-disconnect" onClick={() => setConfirmOff(true)}>Disconnect</Button>
          </div>
        </Card>
      )}

      {pending && view && (
        <Card className="cb-pending">
          <div className="cb-connected-row">
            <Loader2 size={20} className="cb-spin cb-connected-icon" aria-hidden="true" />
            <div className="cb-connected-body">
              <h2 className="cb-connected-title">Waiting for your bank</h2>
              <p className="cb-muted" role="status">Approve sharing on your bank’s page. This page updates when it’s done.</p>
            </div>
            {view.redirectUrl && (
              <Button variant="secondary" size="sm" iconRight={ExternalLink} onClick={() => window.open(view.redirectUrl ?? '', '_blank', 'noopener')}>Open your bank</Button>
            )}
          </div>
        </Card>
      )}

      {view && !connected && !pending && (
        <>
          <Card>
            <CardTitle icon="Landmark">Choose your bank</CardTitle>
            <p className="cb-muted cb-card-lead">Choose every bank your income is paid into or that you pay bills from.</p>
            <ChoiceGrid cols={2} multiple label="Choose your bank" data-req="banks" className="cb-banks">
              {view.available.map(b => (
                <ChoiceCard key={b.id} multiple selected={chosen.includes(b.id)} onClick={() => toggle(b.id)} title={b.name} />
              ))}
            </ChoiceGrid>
          </Card>

          <Card>
            <CardTitle icon="CalendarDays">How many months to share</CardTitle>
            <ChoiceGrid cols={3} label="How many months to share" className="cb-months">
              {MONTHS.map(m => (
                <ChoiceCard key={m.n} selected={months === m.n} onClick={() => setMonths(m.n)} title={`${m.n} months`} desc={m.desc} />
              ))}
            </ChoiceGrid>
          </Card>

          <Card>
            <CardTitle icon="Lock">Your consent</CardTitle>
            <ul className="cb-points">
              <li><Lock size={13} aria-hidden="true" /> You approve sharing on your bank’s own site. We never ask for your internet banking password.</li>
              <li><Lock size={13} aria-hidden="true" /> Access is read only. Nobody can move money.</li>
              <li><Lock size={13} aria-hidden="true" /> You can disconnect at any time.</li>
            </ul>
            <div data-req="bank-consent">
              <CheckItem checked={consent} onToggle={() => setConsent(c => !c)}>
                I agree to share my bank transactions with Lumio Finance. We use them to assess and verify my application and to match me with lenders.
              </CheckItem>
            </div>
          </Card>
        </>
      )}

      {view && !connected && (
        <Card className="cb-alt">
          <div className="cb-connected-row">
            <FileText size={20} className="cb-alt-icon" aria-hidden="true" />
            <div className="cb-connected-body">
              <h2 className="cb-connected-title">Prefer to upload statements?</h2>
              <p className="cb-muted">
                {statements.length
                  ? `${statements.length} ${statements.length === 1 ? 'statement' : 'statements'} saved with your application. Our team will check them.`
                  : 'Upload at least 3 months of PDF statements instead. Our team checks them.'}
              </p>
            </div>
            <Button variant="secondary" size="sm" className="cb-upload-btn" onClick={() => setStatementsOpen(true)}>Upload statements</Button>
          </div>
        </Card>
      )}

      {error && <div className="cb-error" role="alert">{error}</div>}

      <BtnRow missing={done ? [] : guard.missing} blockedAt={done ? null : guard.blockedAt}>
        <BtnGhost onClick={prev}>← Back</BtnGhost>
        {!done && !pending && <Button variant="ghost" className="cb-later" onClick={next}>Do this later</Button>}
        {done || pending
          ? <BtnPrimary onClick={next}>Continue →</BtnPrimary>
          : <BtnPrimary onClick={guard.onContinue} loading={busy} className="cb-connect">Connect my bank</BtnPrimary>}
      </BtnRow>

      <Modal
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        size="sm"
        title="Disconnect your bank?"
        footer={
          <div className="cb-modal-actions">
            <Button variant="ghost" onClick={() => setConfirmOff(false)}>Keep connected</Button>
            <Button variant="danger-ghost" onClick={() => void disconnect()} loading={busy} className="cb-confirm-disconnect">Disconnect</Button>
          </div>
        }
      >
        <p className="cb-muted">We’ll stop receiving your bank transactions and forget what your bank shared. Lenders may then ask you for bank statements instead.</p>
      </Modal>

      <BankStatementUpload open={statementsOpen} onClose={() => setStatementsOpen(false)} kind={statementsKind} />
    </div>
  );
}
