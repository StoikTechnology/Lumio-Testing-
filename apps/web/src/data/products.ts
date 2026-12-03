/**
 * Product catalogue for both journeys.
 *  kind: personal · asset (consumer secured) · commercial-asset · commercial-unsecured
 *  matrixProduct: the Lender Metrix product screened for this choice (null = no policy supplied)
 */
import productsData from '@contracts/reference-data/products.json';

/** Source of truth: contracts/reference-data/products.json (shared with the Python API). */
export const PRODUCT_CATALOG = productsData.catalog;

export const ALL_PRODUCTS = [...PRODUCT_CATALOG.personal, ...PRODUCT_CATALOG.business];
/** One product in the catalogue. */
export type Product = (typeof ALL_PRODUCTS)[number];
export const productById = (id: string | null | undefined): Product => ALL_PRODUCTS.find(p => p.id === id) ?? PRODUCT_CATALOG.personal[0];
export const isAssetProduct = (id: string | null | undefined): boolean => ['asset', 'commercial-asset'].includes(productById(id).kind);
export const isBusinessProduct = (id: string | null | undefined): boolean => productById(id).kind.startsWith('commercial');

export const BUSINESS_PURPOSES = productsData.businessPurposes;

export const EQUIPMENT_CLASSES = productsData.equipmentClasses;
