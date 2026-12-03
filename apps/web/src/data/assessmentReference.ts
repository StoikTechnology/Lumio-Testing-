/**
 * Assessment constants the UI needs to label and lay out what the API returns.
 * Source of truth: contracts/reference-data/assessment.json — the Python engines read
 * the same file (services/api/app/engine/reference.py), so they cannot drift.
 */
import assessment from '@contracts/reference-data/assessment.json';

/** Lender-matrix rule categories, in display order (console matrix rows). */
export const MATRIX_CATEGORIES: readonly string[] = assessment.matrixCategories;

/** Manager pricing-control limits (brokerage $, rate flex %). The API enforces them. */
export const PRICING_CONTROLS = assessment.pricingControls;

/** ASIC comparison-rate benchmark loans. */
export const COMPARISON_BENCHMARK = assessment.comparisonBenchmark;

/** Unified house thresholds for business loans (minimum debt-service cover etc.). */
export const BUSINESS_HOUSE = assessment.businessHouse;

/** Business asset / liability type labels (Business assets & liabilities screen). */
export const BUSINESS_ASSET_LABEL: Readonly<Record<string, string>> = assessment.businessAssetLabels;
export const BUSINESS_LIABILITY_LABEL: Readonly<Record<string, string>> = assessment.businessLiabilityLabels;

/** Every applicant, director and joint applicant must be at least this old (Your profile blocks Continue below it). */
export const MIN_APPLICANT_AGE: number = assessment.minApplicantAge;

/** Employment type labels. */
export const EMPLOYMENT_LABEL: Readonly<Record<string, string>> = assessment.employmentLabels;
