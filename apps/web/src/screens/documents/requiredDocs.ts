/**
 * The documents an application needs, built from the journey answers and the API's customer view.
 * Shared by the Documents upload screen and the Dashboard so both show the same list.
 */
import { INCOME_DOC_MAP } from '../../data/incomeDocMap';
import { INCOME_TYPES } from '../../data/incomeTypes';
import type { CustomerAssessment, CustomerBusiness } from '../../integrations/lumio/types';
import type { JourneyState } from '../../types/journey';

export interface DocDef {
  id: string;
  groupLabel?: string;
  groupIcon?: string;
  title: string;
  subtitle: string;
  icon: string;
  required: boolean;
  stateKey?: string | null;
  extracted: string[];
}

/** A document that sits in a fixed group (identity, housing, business …). */
export interface GroupedDocDef extends DocDef {
  groupLabel: string;
  groupIcon: string;
}

/** not_started · uploaded (stored with the application) · verified / review (payslips: Anika's check). */
export type DocStatus = 'not_started' | 'uploaded' | 'verified' | 'review';

export interface DocItem extends DocDef {
  status: DocStatus;
}

export interface IncomeSection {
  id: string;
  label: string;
  icon: string;
  docs: DocItem[];
}

export interface DocGroup {
  icon: string;
  docs: DocItem[];
  incomeSections?: IncomeSection[];
}

type BusinessProfile = CustomerBusiness['profile'];

const incomeDocMap: Record<string, { docs: DocDef[] } | undefined> = INCOME_DOC_MAP;

// ─── Static document data ─────────────────────────────────────────────────────

const STATIC_DOCS: GroupedDocDef[] = [
  {
    id: 'driver_front', groupLabel: 'Identity', groupIcon: 'Shield',
    title: 'Driver licence (front)', subtitle: 'A clear photo of the front of your licence',
    icon: 'Wallet', required: true, stateKey: 'licence',
    extracted: ['Full name', 'Date of birth', 'Licence number'],
  },
  {
    id: 'driver_back', groupLabel: 'Identity', groupIcon: 'Shield',
    title: 'Driver licence (back)', subtitle: 'The back of your licence, so we can check your address',
    icon: 'Wallet', required: true, stateKey: 'licence_back',
    extracted: ['Residential address', 'Card number', 'Expiry date'],
  },
  {
    id: 'passport', groupLabel: 'Identity', groupIcon: 'Shield',
    title: 'Passport', subtitle: 'The photo page, as a photo or PDF',
    icon: 'BookMarked', required: false, stateKey: null,
    extracted: ['Passport number', 'Country', 'Expiry date'],
  },
  {
    id: 'medicare', groupLabel: 'Identity', groupIcon: 'Shield',
    title: 'Medicare card', subtitle: 'Helps us confirm your identity',
    icon: 'Shield', required: true, stateKey: 'medicare',
    extracted: ['Medicare number', 'Reference number', 'Expiry date'],
  },
  {
    id: 'rate_notice', groupLabel: 'Property', groupIcon: 'Home',
    title: 'Council rates notice', subtitle: 'If you own your home or an investment property',
    icon: 'Home', required: false, stateKey: 'rates',
    extracted: ['Property address', 'Owner name', 'Council valuation'],
  },
];

const HOUSING_DOCS: GroupedDocDef[] = [
  {
    id: 'renter_lease', groupLabel: 'Housing documents', groupIcon: 'Key',
    title: 'Lease agreement', subtitle: 'Signed lease or rental contract from your landlord or agent',
    icon: 'FileText', required: true, stateKey: 'lease',
    extracted: ['Lease address', 'Rent amount', 'Lease term'],
  },
  {
    id: 'rent_receipts', groupLabel: 'Housing documents', groupIcon: 'Key',
    title: 'Rent receipts', subtitle: 'Your rent receipts for the last 3 months',
    icon: 'Receipt', required: false, stateKey: 'rent_receipts',
    extracted: ['Payment amount', 'Payment dates', 'Landlord or agent'],
  },
  {
    id: 'rental_ledger', groupLabel: 'Housing documents', groupIcon: 'Key',
    title: 'Rental ledger', subtitle: 'A record from your agent of your rent payments and any overdue rent',
    icon: 'List', required: false, stateKey: 'rental_ledger',
    extracted: ['Payment history', 'Overdue rent', 'Bond details'],
  },
  {
    id: 'tenancy_agreement', groupLabel: 'Housing documents', groupIcon: 'Key',
    title: 'Tenancy agreement', subtitle: 'If you signed a standard tenancy form instead of a lease',
    icon: 'ClipboardList', required: false, stateKey: null,
    extracted: ['Tenancy address', 'Bond amount', 'Start date'],
  },
];

// Commercial applications: business evidence. Each director's ID and personal
// documents are collected privately through their own portal / the lender's e-ID.
const B = (id: string, title: string, subtitle: string, icon: string, required: boolean, extracted: string[]): GroupedDocDef => ({ id, groupLabel: 'Business documents', groupIcon: 'Building2', title, subtitle, icon, required, stateKey: id, extracted });
function businessDocs(state: JourneyState, biz: BusinessProfile | undefined, path = 'full'): GroupedDocDef[] {
  const f: Partial<BusinessProfile['financials']> = biz?.financials ?? {};
  const noFinancials = !f.provided && path !== 'full';
  return [
    B('biz_bank_statements', 'Business bank statements', 'The last 6 months for every business account. Or connect your bank in the next step.', 'Landmark', path !== 'low', ['Average balance', 'Dishonoured payments', 'ATO payments', 'Money coming in']),
    ...(noFinancials
      ? [B('biz_declaration', 'Business income declaration', 'A signed declaration of your business income', 'FileSignature', true, ['Declared income', 'Who signed', 'Date'])]
      : [
        B('biz_financials', 'Financial statements', `Profit and loss statement and balance sheet for ${f.financialYearEnd ? `the year to 30 June ${f.financialYearEnd} and the year before` : 'the last 2 financial years'}`, 'FileSpreadsheet', true, ['Turnover', 'Net profit', 'Depreciation', 'Interest']),
        B('biz_tax_return', 'Business tax return', 'Your latest lodged company, trust or individual tax return', 'FileText', true, ['Taxable income', 'Date lodged']),
      ]),
    B('biz_bas', 'BAS for the last 4 quarters', 'Business Activity Statements with proof they were lodged', 'Receipt', !!biz?.gstRegistered, ['GST turnover', 'Dates lodged']),
    ...((f.atoDebt ?? 0) > 0 ? [B('biz_ato_statement', 'ATO account statement', f.atoPlan ? 'Your ATO integrated client account statement and payment plan' : 'Your ATO integrated client account statement', 'Landmark', true, ['Balance owing', 'Payment plan status'])] : []),
    ...(state.loanType !== 'bizunsecured' ? [B('biz_tax_invoice', 'Tax invoice or quote', `From the seller of the ${state.loanType === 'equipment' ? 'equipment' : 'vehicle'}, showing the GST and their ABN`, 'ReceiptText', true, ['Seller ABN', 'Price', 'GST', 'Serial number or VIN'])] : []),
    ...(biz?.structure === 'trust' ? [B('biz_trust_deed', 'Trust deed', 'The full deed, including any changes', 'ScrollText', true, ['Trustee', 'Beneficiaries', 'Borrowing power'])] : []),
    ...(biz?.structure === 'partnership' ? [B('biz_partnership', 'Partnership agreement', 'The signed agreement', 'Handshake', false, ['Partners', 'Profit share'])] : []),
  ];
}

const VISA_DOC: GroupedDocDef = {
  id: 'visa_document',
  groupLabel: 'Visa documents',
  groupIcon: 'Plane',
  title: 'Visa document',
  subtitle: 'Grant letter, eVisa confirmation or visa label in passport',
  icon: 'Plane',
  required: true,
  stateKey: 'visa_document',
  extracted: ['Visa subclass', 'Expiry date', 'Work rights'],
};

/** The document kind sent to the API (POST /documents `kind`), and the key the engines read (uploadedDocs). */
export const getDocUploadKey = (doc: DocDef): string => doc.stateKey ?? doc.id;

/** Partner documents are uploaded as the partner's, so they never count as the applicant's own payslips. */
export const docOwner = (doc: DocDef): 'primary' | 'partner' => (doc.id.startsWith('partner') ? 'partner' : 'primary');

/** Payslip card status follows Anika's extraction and the income check. */
export function payslipStatusOf(state: JourneyState, assessment: CustomerAssessment | null | undefined, stored?: Set<string>): DocStatus {
  const incomeStatus = assessment?.income.status ?? 'unverified';
  const has = (state.payslips?.some(p => p.documentId) ?? false) || !!stored?.has('payslips');
  return !has ? 'not_started'
    : incomeStatus === 'verified' ? 'verified'
    : incomeStatus === 'unverified' ? 'uploaded'
    : 'review';
}

/**
 * Document groups (label → docs with their upload status) in display order.
 * `stored`: the kinds the API holds for this application (documentStore). A document counts as uploaded
 * only when the API has stored a file for it; without the list (not loaded yet) nothing counts.
 */
export function buildDocGroups(state: JourneyState, assessment: CustomerAssessment | null | undefined, stored?: Set<string>): Map<string, DocGroup> {
  const requiresRentalDocs = state.livingStatus === 'rent---agent' || state.livingStatus === 'rent---private';
  const isVisaHolder = state.residency === 'visa';
  const payslipStatus = payslipStatusOf(state, assessment, stored);
  const has = (doc: DocDef): boolean => !!stored?.has(getDocUploadKey(doc));
  const map = new Map<string, DocGroup>();
  const seen = new Set<string>();
  const incomeDocIds = new Set<string>();

  const push = (groupLabel: string, groupIcon: string, doc: DocDef) => {
    if (seen.has(doc.id)) return;
    seen.add(doc.id);
    if (!map.has(groupLabel)) map.set(groupLabel, { icon: groupIcon, docs: [] });
    map.get(groupLabel)?.docs.push({
      ...doc,
      status: has(doc) ? 'uploaded' : 'not_started',
    });
  };

  const withStatus = (doc: DocDef): DocItem => ({
    ...doc,
    status: doc.id === 'payslips' ? payslipStatus : has(doc) ? 'uploaded' : 'not_started',
  });

  if (state.loanUse === 'business') {
    businessDocs(state, assessment?.business?.profile, assessment?.business?.svc.docPath.id ?? undefined).forEach((d) => push(d.groupLabel, d.groupIcon, d));
    STATIC_DOCS.filter(d => d.groupLabel === 'Identity').forEach((d) => push('Your identity', d.groupIcon, d));
    return map;
  }

  STATIC_DOCS.forEach((d) => push(d.groupLabel, d.groupIcon, d));

  const incomeSections = (state.incomeTypes ?? [])
    .map((typeId): IncomeSection | null => {
      const entry = incomeDocMap[typeId];
      const type = INCOME_TYPES.find((item) => item.id === typeId);
      if (!entry || !type) return null;

      const docs = entry.docs
        .filter((doc) => {
          if (seen.has(doc.id) || incomeDocIds.has(doc.id)) return false;
          seen.add(doc.id);
          incomeDocIds.add(doc.id);
          return true;
        })
        .map(withStatus);

      if (docs.length === 0) return null;

      return {
        id: typeId,
        label: type.label,
        icon: type.icon,
        docs,
      };
    })
    .filter((section): section is IncomeSection => section !== null);

  if (incomeSections.length > 0) {
    map.set('Income documents', {
      icon: 'Briefcase',
      docs: incomeSections.flatMap((section) => section.docs),
      incomeSections,
    });
  }

  if (requiresRentalDocs) {
    HOUSING_DOCS.forEach((d) => push(d.groupLabel, d.groupIcon, d));
  }

  // Partner's income supports living expenses (personal loans) — 2 most recent payslips
  if (state.partnerSupport && ['married', 'defacto'].includes(state.relationshipStatus)) {
    const pn = [state.partner?.firstName, state.partner?.lastName].filter(Boolean).join(' ') || 'your partner';
    push("Partner's income", 'HeartHandshake', {
      id: 'partner_payslips', groupLabel: "Partner's income", groupIcon: 'HeartHandshake',
      title: `${pn}'s 2 most recent payslips`, subtitle: 'Both should show earnings so far this financial year. We use them to show how living costs are shared. Your partner won\'t be a borrower.',
      icon: 'FileText', required: true, stateKey: 'partner_payslips', extracted: ['Employer', 'Pay before tax', 'How often they\'re paid', 'Earnings this financial year'],
    });
  }

  if (isVisaHolder) {
    push(VISA_DOC.groupLabel, VISA_DOC.groupIcon, VISA_DOC);
  }

  return map;
}

/** All documents in display order. */
export const allDocs = (groups: Map<string, DocGroup>): DocItem[] => [...groups.values()].flatMap(g => g.docs);

/** A document is done once a file is stored with the application, whether or not we've finished checking it. */
export const isDocDone = (d: DocItem): boolean => d.status !== 'not_started';

export interface DocProgress {
  total: number;
  done: number;
  pct: number;
  outstanding: DocItem[];
}

/** The one counting rule for required documents (Upload documents, Verification status and the Dashboard). */
export function documentProgress(groups: Map<string, DocGroup>): DocProgress {
  const required = allDocs(groups).filter(d => d.required);
  const done = required.filter(isDocDone).length;
  return {
    total: required.length,
    done,
    pct: required.length ? Math.round((done / required.length) * 100) : 0,
    outstanding: required.filter(d => !isDocDone(d)),
  };
}
