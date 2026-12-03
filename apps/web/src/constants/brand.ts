/**
 * Lumio Finance brand details (brand guide v1.0, docs/brand/README.md). The one place the
 * business details, tagline and logo files live: import from here, never type them into a screen.
 */
import logoLight from '../assets/brand/lumio-logo.svg';
import logoDark from '../assets/brand/lumio-logo-dark.svg';
import logoMark from '../assets/brand/lumio-mark.svg';

export const BRAND = {
  name: 'Lumio Finance',
  tagline: 'A brighter way to finance.',
  line: 'Smarter lending for everyday Australians.',
} as const;

export interface BrandContact {
  /** lucide icon name (rendered through common/Icon) */
  icon: 'MapPin' | 'Phone' | 'Mail' | 'Globe';
  label: string;
  text: string;
  href?: string;
}

export const BUSINESS = {
  address: '34 Freedom Drive, Kallangur QLD 4503, Australia',
  phone: '07 3523 6347',
  phoneHref: 'tel:+61735236347',
  email: 'contact@lumiofinance.com.au',
  website: 'lumiofinance.com.au',
  websiteHref: 'https://lumiofinance.com.au',
  crn: '538734',
} as const;

/** Address, phone, email and website, in the order the brand guide's footer shows them. */
export const BUSINESS_CONTACTS: readonly BrandContact[] = [
  { icon: 'MapPin', label: 'Address', text: BUSINESS.address },
  { icon: 'Phone', label: 'Phone', text: BUSINESS.phone, href: BUSINESS.phoneHref },
  { icon: 'Mail', label: 'Email', text: BUSINESS.email, href: `mailto:${BUSINESS.email}` },
  { icon: 'Globe', label: 'Website', text: BUSINESS.website, href: BUSINESS.websiteHref },
];

/** Logo files: the light version for light backgrounds, the dark version for Midnight, the ring on its own. */
export const LOGO = { light: logoLight, dark: logoDark, mark: logoMark } as const;
