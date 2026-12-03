import { ShieldCheck } from 'lucide-react';
import anikaLogo from '../../assets/anika.png';
import { useTypewriter } from './useTypewriter';
import './AnikaPanel.css';

export interface AnikaPanelProps {
  message: string;
  /**
   * Type the message out. Only for text that is really being streamed from the LLM; static copy
   * always renders at once (DS-17). Ignored under prefers-reduced-motion.
   */
  stream?: boolean;
  /** Deprecated: static messages render instantly. Kept so existing call sites compile. */
  thinkingMs?: number;
  /** Deprecated: see `stream`. */
  charSpeed?: number;
}

export function AnikaPanel({ message, stream = false }: AnikaPanelProps) {
  const { text, typing } = useTypewriter(message, stream);
  return (
    <div className="anika-panel">
      <div className="ap-header">
        <div className="ap-avatar-wrap">
          <div className="ap-avatar-ring" />
          <div className="ap-avatar">
            <img src={anikaLogo} alt="" className="ap-avatar-logo" />
          </div>
        </div>
        <div className="ap-header-body">
          <div className="ap-name">Anika</div>
          <div className="ap-status"><span className="ap-status-done">Our AI assistant</span></div>
        </div>
      </div>

      <div className="ap-body">
        <p className="ap-message" aria-live={stream ? 'polite' : undefined}>
          {text}
          {typing && <span className="ap-cursor" aria-hidden="true" />}
        </p>
      </div>

      <div className="ap-footer">
        <div className="ap-footer-divider" />
        <div className="ap-footer-trust">
          <ShieldCheck size={12} aria-hidden="true" />
          <span>Anika gives estimates, not offers.</span>
        </div>
      </div>
    </div>
  );
}
