import privacyData from '@contracts/reference-data/privacy.json';
import { LICENSEE } from './legalDisclosures';

/** Credit licensee line, from config (VITE_LICENSEE_NAME, VITE_ACL_NUMBER). Never typed into the reference data. */
export const LICENSEE_LINE = `Credit assistance is provided by ${LICENSEE.name}, Australian Credit Licence ${LICENSEE.acl}.`;

/**
 * Source of truth: contracts/reference-data/privacy.json (shared with the Python API).
 * Sections marked `showLicensee` end with the licensee line from config.
 */
export const PRIVACY_SECTIONS: { title: string; body: string }[] = privacyData.sections.map(s =>
  ({ title: s.title, body: 'showLicensee' in s && s.showLicensee ? `${s.body} ${LICENSEE_LINE}` : s.body }));

export const DECLARATIONS = privacyData.declarations;

/** A full legal document the customer accepts (PF-1). The API records the accepted `version` in the consents section. */
export interface ConsentDocument {
  id: string;
  title: string;
  version: string;
  versionLabel: string;
  /** From config (VITE_CREDIT_GUIDE_URL / VITE_PRIVACY_URL). Empty only in development and demo builds. */
  url: string;
}

const URLS: Record<string, string> = { creditGuide: LICENSEE.creditGuideUrl, privacyPolicy: LICENSEE.privacyUrl };

export const CONSENT_DOCUMENTS: ConsentDocument[] = privacyData.documents.map(d => ({ ...d, url: URLS[d.id] ?? '' }));

/** The declaration that accepts the full documents (its index in DECLARATIONS). */
export const DOCUMENTS_DECLARATION: number = privacyData.documentsDeclaration;
