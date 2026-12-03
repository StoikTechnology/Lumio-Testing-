import { Icon } from '../common/Icon';
import { BRAND, BUSINESS, BUSINESS_CONTACTS } from '../../constants/brand';
import { cn } from '../../utils/cn';
import { BrandLogo } from './BrandLogo';
import './Brand.css';

export interface BrandFooterProps {
  /** bar: one slim row under the main content (desktop). stack: a compact list (phone navigation drawer). */
  layout?: 'bar' | 'stack';
  className?: string;
}

/** Business details from constants/brand.ts, styled like the brand guide's footer bar. */
export function BrandFooter({ layout = 'bar', className }: BrandFooterProps) {
  return (
    <div className={cn('brand-footer', `brand-footer--${layout}`, className)} role="group" aria-label={`${BRAND.name} contact details`}>
      {layout === 'bar' && <BrandLogo size="sm" className="bf-logo" />}
      <ul className="bf-list">
        {BUSINESS_CONTACTS.map(c => (
          <li key={c.label} className="bf-item">
            <span className="bf-ico" aria-hidden="true"><Icon name={c.icon} size={14} /></span>
            <span className="sr-only">{c.label}: </span>
            {c.href
              ? <a className="bf-link" href={c.href} {...(c.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{c.text}</a>
              : <span>{c.text}</span>}
          </li>
        ))}
        <li className="bf-item bf-crn">CRN {BUSINESS.crn}</li>
      </ul>
    </div>
  );
}
