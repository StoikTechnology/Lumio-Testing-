import { IconBadge } from '../common/IconBadge';
import { Button } from '../common/Button';
import type { MouseEventHandler, ReactNode } from 'react';
import './DocItem.css';

export interface DocItemProps {
  /** lucide icon name, or a rendered icon */
  icon?: ReactNode;
  name?: ReactNode;
  sub?: ReactNode;
  actionLabel?: ReactNode;
  actionPrimary?: boolean;
  onAction?: MouseEventHandler<HTMLButtonElement>;
}

export function DocItem({ icon, name, sub, actionLabel, actionPrimary, onAction }: DocItemProps) {
  return (
    <div className="doc-item">
      {typeof icon === 'string' ? (
        <IconBadge name={icon} iconSize={18} />
      ) : (
        <IconBadge iconSize={18}>{icon}</IconBadge>
      )}
      <div className="doc-info">
        <div className="doc-name">{name}</div>
        <div className="doc-sub">{sub}</div>
      </div>
      <div className="doc-action">
        <Button size="sm" variant={actionPrimary ? 'primary' : 'secondary'} className={actionPrimary ? 'ob-btn' : undefined} onClick={onAction}>
          {actionLabel}
        </Button>
      </div>
    </div>
  );
}
