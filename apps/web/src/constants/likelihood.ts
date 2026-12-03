import type { CustomerLikelihood } from '../integrations/lumio/types';

/** Bar fill for each approval-likelihood band (display only — the band itself comes from the API). */
export const LIKELIHOOD_FILL: Record<CustomerLikelihood['band'], number> = { high: 85, medium: 62, low: 38, unlikely: 15 };
