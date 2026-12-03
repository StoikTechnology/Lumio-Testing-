import type { CSSProperties, ReactNode } from 'react';
import './AnikaStrip.css';

export interface AnikaStripProps {
  children?: ReactNode;
  style?: CSSProperties;
}

export function AnikaStrip({ children, style }: AnikaStripProps) {
  return (
    <div className="anika-strip" style={style}>
      <div className="ai-orb">AI</div>
      <div className="ai-txt">{children}</div>
    </div>
  );
}

export function AiOrbLg() {
  return <div className="ai-orb-lg">AI</div>;
}
