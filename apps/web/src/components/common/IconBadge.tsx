import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import './IconBadge.css';

export interface IconBadgeProps extends HTMLAttributes<HTMLDivElement> {
  /** lucide-react icon name; when omitted, children are rendered instead */
  name?: string;
  children?: ReactNode;
  /** Accepted for compatibility; the badge footprint is standardised. */
  size?: 'sm' | 'md' | 'lg' | string;
  iconSize?: number;
}

export function IconBadge({ name, children, size: _size = 'md', iconSize, className = '', style, ...props }: IconBadgeProps) {
  // Standardize visual footprint: ignore size variations for section headers
  const finalIconSize = iconSize ?? 15;
  const icon = name ? <Icon name={name} size={finalIconSize} /> : children;

  return (
    <div
      className={['icon-badge', className].filter(Boolean).join(' ')}
      style={style}
      {...props}
    >
      {icon}
    </div>
  );
}
