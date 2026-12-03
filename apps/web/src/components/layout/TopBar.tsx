import { CircleDot, Activity } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SCREENS, flowScreens } from '../../constants/screens';
import { getInitials } from '../../utils/format';
import { cn } from '../../utils/cn';
import { useLumioSync } from '../../integrations/lumio/useLumioSync';
import type { SyncStatus } from '../../integrations/lumio/types';
import { BrandLogo } from '../brand/BrandLogo';
import './TopBar.css';

// Assessment console is a staff/broker tool. Hide it on customer-facing builds
// with VITE_ASSESSMENT_CONSOLE=off in .env.production.
const CONSOLE_ENABLED = import.meta.env.VITE_ASSESSMENT_CONSOLE !== 'off';

/** Save indicator wording per sync status (nothing until the first save). */
const SAVE_LABEL: Record<SyncStatus, string | null> = { idle: null, syncing: 'Saving…', saved: 'Saved', retrying: 'Retrying…', error: "Couldn't save" };

export interface TopBarProps {
  onMenuClick?: () => void;
}

export function TopBar({ onMenuClick }: TopBarProps) {
  const { state, assessment, estimate, updateState, flow } = useApp();
  const sync = useLumioSync();
  const recStatus = assessment?.recommendation.status;
  const dot = !assessment ? 'pend' : ({ recommend: 'ok', conditional: 'warn', incomplete: 'pend' } as Record<string, string | undefined>)[String(recStatus)] ?? 'bad';
  // The API is unreachable: say so calmly (saving retries automatically, estimates retry too).
  const offline = estimate.status === 'error' || (estimate.error !== null && sync.status !== 'syncing');
  const saveStatus: SyncStatus = sync.status === 'idle' && offline ? 'retrying' : sync.status;
  const { currentScreen, firstName, lastName } = state;
  const screen = SCREENS[currentScreen];
  const visible = flowScreens(flow);
  const pos = Math.max(0, visible.findIndex(s => s.index === currentScreen));
  // Hidden until the customer's initials exist: a "?" looks like a help button (DS-18).
  const initials = getInitials(firstName, lastName).replace('?', '');

  return (
    <div className="topbar">
      <div className="topbar-left">
        <button type="button" className="topbar-hamburger" onClick={onMenuClick} aria-label="Open navigation">
          <span /><span /><span />
        </button>
        <BrandLogo size="sm" className="topbar-logo" />
        <span className="topbar-step">Step {pos + 1} of {visible.length}</span>
        <span className="topbar-step-short"><span aria-hidden="true">{pos + 1}/{visible.length}</span><span className="sr-only">Step {pos + 1} of {visible.length}</span></span>
        <span className="topbar-divider" aria-hidden="true">·</span>
        <span className="topbar-title">{screen?.label}</span>
      </div>
      <div className="topbar-right">
        {SAVE_LABEL[saveStatus] && <span className={cn('save-indicator', `save-${saveStatus}`)} role="status"
          title={[sync.applicationId && `Application ${sync.applicationId}`, sync.status === 'error' && 'Check the highlighted details',
            offline && "We can't reach Lumio Finance right now. We'll keep trying."].filter(Boolean).join(' · ') || undefined}>
          <CircleDot size={8} />
          {offline && saveStatus === 'retrying' ? 'Offline · retrying…' : SAVE_LABEL[saveStatus]}
        </span>}
        {CONSOLE_ENABLED && flow !== 'director' && <button
          className={`ac-toggle${state.consoleOpen ? ' on' : ''}`}
          onClick={() => updateState({ consoleOpen: !state.consoleOpen })}
          aria-pressed={state.consoleOpen}
          title="Show what the lender matrix, policy and serviceability engines are doing"
        >
          <Activity size={13} />
          <span className="ac-toggle-lbl">Assessment console</span>
          <span className={cn('ac-dot', `ac-dot-${dot}`)} />
        </button>}
        {initials && <div className="topbar-avatar" aria-hidden="true">{initials}</div>}
      </div>
    </div>
  );
}
