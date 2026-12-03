import type { CSSProperties, ReactNode } from 'react';
import './Badge.css';

export interface BadgeProps {
  children?: ReactNode;
  variant?: string;
  style?: CSSProperties;
}

export function Badge({ children, variant = 'blue', style }: BadgeProps) {
  return (
    <span className={`badge badge-${variant}`} style={style}>
      {children}
    </span>
  );
}

export interface SvcPillProps {
  children?: ReactNode;
  variant?: string;
}

export function SvcPill({ children, variant }: SvcPillProps) {
  return <div className={`svc-pill ${variant}`}>{children}</div>;
}
