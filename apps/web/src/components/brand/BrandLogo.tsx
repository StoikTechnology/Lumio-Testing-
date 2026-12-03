import { BRAND, LOGO } from '../../constants/brand';
import { cn } from '../../utils/cn';
import './Brand.css';

/** Logo artwork is 573 × 202 (viewBox of assets/brand/lumio-logo.svg). */
const RATIO = 202 / 573;

export interface BrandLogoProps {
  /** light: for light backgrounds (default). dark: for Midnight surfaces. */
  tone?: 'light' | 'dark';
  /** md 148px (sidebar), sm 120px (the brand guide's web minimum) */
  size?: 'md' | 'sm';
  className?: string;
}

/**
 * The Lumio Finance logo (brand guide v1.0): never recoloured, stretched or given effects, never
 * narrower than 120px, with clear space around it (--logo-clear).
 */
export function BrandLogo({ tone = 'light', size = 'md', className }: BrandLogoProps) {
  const w = size === 'sm' ? 120 : 148;
  return (
    <img
      src={tone === 'dark' ? LOGO.dark : LOGO.light}
      alt={BRAND.name}
      width={w}
      height={Math.round(w * RATIO)}
      className={cn('brand-logo', `brand-logo--${size}`, className)}
      draggable={false}
    />
  );
}
