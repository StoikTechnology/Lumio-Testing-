import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import './ScreenHeader.css';

export interface ScreenHeaderProps {
  eyebrow?: ReactNode;
  title?: ReactNode;
  titleGradient?: ReactNode;
  sub?: ReactNode;
}

export function ScreenHeader({ eyebrow, title, titleGradient, sub }: ScreenHeaderProps) {
  return (
    <div className="screen-header">
      {eyebrow && (
        <div className="screen-eyebrow">
          <Sparkles size={10} />
          {eyebrow}
        </div>
      )}
      <div className="screen-title">
        {title}
        {titleGradient && <span> {titleGradient}</span>}
      </div>
      {sub && <div className="screen-sub">{sub}</div>}
    </div>
  );
}
