import type { CSSProperties, ReactNode } from 'react';
import { IconBadge } from './IconBadge';
import './Card.css';

export interface CardProps {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function Card({ children, className = '', style }: CardProps) {
  return (
    <div className={`card ${className}`} style={style}>
      {children}
    </div>
  );
}

export interface CardTitleProps {
  /** lucide-react icon name */
  icon?: string;
  children?: ReactNode;
  /** Accepted for compatibility; no longer applied. */
  iconWrapperClass?: string;
  iconSize?: number;
}

export function CardTitle({ icon, children, iconWrapperClass: _iconWrapperClass = '', iconSize = 18 }: CardTitleProps) {
  return (
    <div className="card-title">
      {icon && (
        <IconBadge name={icon} iconSize={iconSize} />
      )}
      {children}
    </div>
  );
}
