import type { CSSProperties, ReactNode } from 'react';
import anikaLogo from '../../assets/anika.png';
import { cn } from '../../utils/cn';
import { useTypewriter } from './useTypewriter';
import './AnikaPanel.css';
import './AnikaInsightCard.css';

export type AnikaInsightVariant = 'warning' | 'error' | 'info' | 'success';

interface VariantMeta { title: string; badge: string }

const VARIANT_META: Record<AnikaInsightVariant, VariantMeta> = {
  warning: { title: 'Needs your attention', badge: '⚠' },
  error:   { title: 'Action needed',        badge: '⊘' },
  info:    { title: 'AI insight',           badge: '✦' },
  success: { title: 'Check complete',       badge: '✓' },
};

export interface AnikaInsightCardProps {
  variant?: AnikaInsightVariant;
  title?: ReactNode;
  /** Deprecated: static messages render instantly (DS-17). */
  thinkingLabel?: ReactNode;
  summary?: ReactNode;
  message?: string;
  /** Type the message out: only for text streamed from the LLM. Never for static copy. */
  stream?: boolean;
  /** Deprecated: ignored. */
  thinkingMs?: number;
  style?: CSSProperties;
  className?: string;
  /** Static extra content under the message (for example a list of suggestions). */
  children?: ReactNode;
  /** Passed through (for example data-req, or an id to link to). */
  id?: string;
  'aria-label'?: string;
}

/** Anika's note on a screen: an avatar, a status title, the message and an optional summary callout. */
export function AnikaInsightCard({ variant = 'warning', title, summary, message = '', stream = false, style, className, children, id, 'aria-label': ariaLabel }: AnikaInsightCardProps) {
  const meta: VariantMeta = (VARIANT_META as Partial<Record<string, VariantMeta>>)[variant] ?? VARIANT_META.info;
  const { text, typing } = useTypewriter(message, stream);
  return (
    <div className={cn('anika-panel', `anic--${variant}`, className)} style={style} id={id} role={ariaLabel ? 'region' : undefined} aria-label={ariaLabel}>
      <div className="ap-header">
        <div className="ap-avatar-wrap">
          <div className="ap-avatar-ring" />
          <div className="ap-avatar">
            <img src={anikaLogo} alt="" className="ap-avatar-logo" />
          </div>
        </div>
        <div className="ap-header-body">
          <div className="ap-name">Anika</div>
          <div className="ap-status">
            <span className={cn('anic-status', `anic-status--${variant}`)}>{title ?? meta.title}</span>
          </div>
        </div>
      </div>

      {(message || children) && (
        <div className={cn('ap-body', children != null && 'ap-body--rich')}>
          {message && (
            <p className="ap-message" aria-live={stream ? 'polite' : undefined}>
              {text}
              {typing && <span className="ap-cursor" aria-hidden="true" />}
            </p>
          )}
          {children}
        </div>
      )}

      {summary && !typing && (
        <div className={cn('anic-callout', `anic-callout--${variant}`)}>
          <span className="anic-callout-badge" aria-hidden="true">{meta.badge}</span>
          <span>{summary}</span>
        </div>
      )}
    </div>
  );
}
