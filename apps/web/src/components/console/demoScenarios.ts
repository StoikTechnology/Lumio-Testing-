/**
 * Demo customers for the Assessment console — fill the whole journey in one
 * click so reviewers can see how the API's engines assess and recommend.
 * All people, employers and payslips here are fictitious.
 *
 * Demo payslips are the extraction the Anika LLM service returns for the sample
 * PDFs in public/samples (rules parser, LLM_PROVIDER=none) — precomputed in
 * demoPayslips.json, and sent to POST /v1/staff/assess as a what-if together with
 * the demo credit score and bank conduct. Nothing is uploaded or saved.
 */
import demoPayslips from './demoPayslips.json';
import { flowScreens, screenIndex } from '../../constants/screens';
import type { BusinessDetails, Director, Flow, InviteStatus, JourneyPatch, PartySummary, Payslip } from '../../types/journey';

/** One click-to-load demo customer. */
export interface DemoScenario {
  id: string;
  label: string;
  blurb: string;
  build: () => Promise<JourneyPatch>;
}

/** A demo director / guarantor (see demoDirectors). */
interface DemoPerson {
  name: string;
  role?: string;
  share: number;
  email: string;
  mobile: string;
  guarantor?: boolean;
  status?: InviteStatus;
  progress?: number;
  summary?: PartySummary;
}

/** The two sample payslips as the API's extraction service reads them. */
const samplePayslips = async (): Promise<Payslip[]> => demoPayslips.map(p => ({ ...p, warnings: [...p.warnings], missing: [...p.missing] }));

const JANE = {
  loanUse: 'personal', flowOverride: null,
  loanType: 'personal', securityType: 'unsecured', loanAmount: 25000, loanTerm: 60, purpose: 'debt',
  deposit: 0, balloonPct: 0,
  relationshipStatus: 'single', dependants: 0, dependantAges: [], residency: 'citizen',
  employmentTypes: ['full-time'], livingStatus: 'rent---agent',
  firstName: 'Jane', middleName: 'Mary', lastName: 'Smith', email: 'jane.smith@example.com', mobile: '0412345678',
  dob: new Date(1990, 4, 3),
  addresses: [{ address: '12 Example St, Brisbane QLD 4000', years: '4', months: '2', status: 'rent---agent' }],
  empHistory: { 'full-time': [{ employer: 'ACME Logistics', role: 'Operations Coordinator', phone: '0731234567', years: '3', months: '1' }] },
  incomeTypes: ['wage'],
  incomeEntries: { wage: { amount: '115000', frequency: 'annually' } },
  assets: {}, assetsData: {}, realEstateLinks: {},
  liabilities: { creditcard: true, personalloan: true },
  liabilitiesData: {
    creditcard: { nextId: 2, items: { 1: { lender: 'ANZ', cardLimit: '10000', currentBalance: '3000', consolidate: true } } },
    personalloan: { nextId: 2, items: { 1: { lender: 'Latitude', amountBorrowed: '12000', currentBalance: '8000', interestRate: '13.99', monthlyRepayments: '350', consolidate: true } } },
  },
  expenses: { groceries: 1100, utilities: 380, transport: 350, education: 0, health: 280, entertainment: 350, clothing: 150, other: 100 },
  rent: { sole: 'yes', amount: '550', frequency: 'Weekly' },
  noAssets: true, expensesConfirmed: true,
  bureauScore: 745, bankConnected: true, bankConduct: 'clean',
} satisfies JourneyPatch;

const unconsolidated = {
  creditcard: { nextId: 2, items: { 1: { ...JANE.liabilitiesData.creditcard.items[1], consolidate: false } } },
  personalloan: { nextId: 2, items: { 1: { ...JANE.liabilitiesData.personalloan.items[1], consolidate: false } } },
};

/* ── Business demos (fictional entities from the demo ABN register) ───────── */
const HARBOURLINE = {
  structure: 'company', abn: '10612345678', acn: '612345678', entityName: 'HARBOURLINE LOGISTICS PTY LTD', tradingName: 'Harbourline Freight',
  businessNames: ['Harbourline Freight', 'Harbourline Logistics'], abnStatus: 'Active', abnRegisteredFrom: '2019-03-14', gstRegistered: true, gstRegisteredFrom: '2019-04-01',
  entityType: 'Australian Private Company', lookupSource: 'Demo register', address: '12 Wharf Street', state: 'QLD', postcode: '4008',
  industry: 'Transport, postal & warehousing', industryCode: 'I', description: 'Freight & last-mile delivery', employees: '5–19', turnoverBand: '$1m–$5m', premises: 'leased',
} satisfies BusinessDetails;
const GREENFIELD = {
  structure: 'company', abn: '90709876540', acn: '709876540', entityName: 'GREENFIELD EARTHWORKS PTY LTD', tradingName: 'Greenfield Earthworks',
  businessNames: ['Greenfield Earthworks'], abnStatus: 'Active', abnRegisteredFrom: '2024-11-04', gstRegistered: true, gstRegisteredFrom: '2024-12-01',
  entityType: 'Australian Private Company', lookupSource: 'Demo register', address: '4 Industrial Drive', state: 'NSW', postcode: '2340',
  industry: 'Construction', industryCode: 'E', description: 'Civil earthworks & site preparation', employees: '2–4', turnoverBand: '$250k–$1m', premises: 'home',
} satisfies BusinessDetails;

/** Directors with a simulated invite status (status + the flags commercial credit needs — never their answers). */
function demoDirectors(people: DemoPerson[]): Director[] {
  return people.map((p, i) => {
    const d = { id: `demo-d${i}`, name: p.name, role: p.role ?? 'Director', shareholding: p.share, appointed: '', email: p.email, mobile: p.mobile, guarantor: p.guarantor ?? true, isApplicant: i === 0, token: null };
    if (d.isApplicant) return d;                    // completes their profile inside the application
    if (!d.guarantor || !p.status) return { ...d, invite: { status: 'not_sent' } };
    const done = p.status === 'completed';
    return { ...d, token: 'demo', invite: { status: p.status, progress: done ? 100 : p.progress ?? 0, ...(done ? { completedAt: new Date().toISOString(), summary: p.summary } : {}) } };
  });
}

const BIZ_BASE = {
  loanUse: 'business', flowOverride: null, firstName: 'Jane', middleName: 'Mary', lastName: 'Smith', email: 'jane@harbourline.example', mobile: '0412345678',
  // Applicant director's own personal profile (completed in the application)
  dob: new Date(1985, 2, 11), residency: 'citizen', relationshipStatus: 'married', dependants: 1, dependantAges: [8], livingStatus: 'owner',
  addresses: [{ address: '8 Bayview Tce, Wynnum QLD 4178', years: '6', months: '0', status: 'owner' }],
  employmentTypes: ['self-employed'], empHistory: { 'self-employed': [{ employer: 'Harbourline Logistics Pty Ltd', role: 'Director', phone: '', years: '7', months: '6' }] },
  incomeTypes: ['selfemployed'], incomeEntries: { selfemployed: { amount: '120000', frequency: 'annually' } },
  assets: { realestate: true }, realEstateLinks: {}, liabilities: {}, liabilitiesData: {}, noLiabilities: true, expensesConfirmed: true,
  assetsData: { realestate: { nextId: 2, items: { 1: { propertyType: 'owner-occupied', marketValue: '950000', address: '8 Bayview Tce, Wynnum QLD 4178' } } } },
  expenses: { groceries: 1400, utilities: 450, transport: 400, education: 300, health: 300, entertainment: 350, clothing: 200, other: 150 },
  rent: { amount: '', frequency: 'Monthly', sole: true }, checkedConsents: [0, 1, 2],
  checkedEligibility: ['b-abn', 'b-use', 'b-directors', 'b-ato', 'no-defaults'],
  vehicleCondition: 'new', purchaseType: 'dealer', vehicleFound: true, deposit: 0, balloonPct: 0, gstOnPurchase: true,
  bureauScore: 745, bankConnected: true, bankConduct: 'clean', payslips: [], uploadedDocs: {},
} satisfies JourneyPatch;

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'strong',
    label: 'Verified — shortlisted',
    blurb: 'Declares $115k; payslips show $117k. $25k personal loan consolidating a card and a personal loan.',
    build: async () => ({ ...JANE, payslips: await samplePayslips(), uploadedDocs: { payslips: true } }),
  },
  {
    id: 'overstated',
    label: 'Income overstated',
    blurb: 'Declares $150k but payslips support $117k. The house variance check blocks every lender.',
    build: async () => ({ ...JANE, incomeEntries: { wage: { amount: '150000', frequency: 'annually' } }, payslips: await samplePayslips(), uploadedDocs: { payslips: true } }),
  },
  {
    id: 'restructure',
    label: 'Needs restructure',
    blurb: 'Declares $100k, forgets to consolidate existing debts. Engine finds the fix.',
    build: async () => ({ ...JANE, incomeEntries: { wage: { amount: '100000', frequency: 'annually' } }, liabilitiesData: unconsolidated, bankConnected: false, payslips: [], uploadedDocs: {} }),
  },
  {
    id: 'usedcar',
    label: 'Used car, private sale',
    blurb: '$40k used car from a private seller, $5k deposit. Nine lender products screened; watch the dealer-only rule.',
    build: async () => ({ ...JANE, loanType: 'car', vehicleCondition: 'used', purchaseType: 'private', vehicleFound: true, loanAmount: 40000, deposit: 5000, purpose: 'vehicle', payslips: await samplePayslips(), uploadedDocs: { payslips: true } }),
  },
  {
    id: 'bizvehicle',
    label: 'Business — delivery van',
    blurb: 'Harbourline Logistics (company, ABN 7 yrs): $65k new van, EBITDA $182k, existing equipment loan. Both directors finished their private profiles.',
    build: async () => ({
      ...BIZ_BASE, loanType: 'bizvehicle', loanAmount: 65000, loanTerm: 60, business: HARBOURLINE,
      directors: demoDirectors([
        { name: 'Jane Smith', share: 60, email: 'jane@harbourline.example', mobile: '0412345678', status: 'completed', summary: { homeowner: true, residency: 'citizen', age: 41, consents: 4 } },
        { name: 'Michael Chen', share: 40, email: 'michael@harbourline.example', mobile: '0423456789', status: 'completed', summary: { homeowner: false, residency: 'pr', age: 37, consents: 4 } },
      ]),
      businessFinancials: { turnover: '1200000', netProfit: '140000', depreciation: '30000', interestPaid: '12000', addbacks: '0', financialYearEnd: '2026', yearsTrading: '7', basLodged: true, atoDebt: '', atoPlan: null },
      businessAssets: [{ id: 'a1', type: 'cash', description: 'Operating account', value: '80000' }, { id: 'a2', type: 'vehicles', description: '3 vans, 1 truck', value: '210000' }, { id: 'a3', type: 'debtors', description: '', value: '145000' }],
      businessLiabilities: [{ id: 'l1', type: 'equipment', lender: 'Pepper Money', balance: '40000', limit: '', monthly: '1100', refinance: false }, { id: 'l2', type: 'overdraft', lender: 'NAB', balance: '', limit: '50000', monthly: '', refinance: false }],
    }),
  },
  {
    id: 'equipment',
    label: 'Business — excavator, 23-month ABN',
    blurb: 'Greenfield Earthworks: $150k excavator ($130k financed). ABN is 23 months old; Pepper (the only equipment lender in the matrix) needs 24 months, so the engine declines with the cited rule. One director is still completing their profile; ATO debt is on a plan.',
    build: async () => ({
      ...BIZ_BASE, firstName: 'Priya', middleName: '', noMiddleName: true, lastName: 'Patel', email: 'priya@greenfield.example', mobile: '0434567890', dob: new Date(1992, 6, 2), loanType: 'equipment', equipmentClass: 'primary', loanAmount: 150000, deposit: 20000, loanTerm: 60, business: GREENFIELD,
      checkedEligibility: ['b-abn', 'b-use', 'b-directors', 'b-ato', 'no-defaults'],
      directors: demoDirectors([
        { name: 'Priya Patel', share: 50, email: 'priya@greenfield.example', mobile: '0434567890', status: 'completed', summary: { homeowner: true, residency: 'citizen', age: 34, consents: 4 } },
        { name: 'Tom Walsh', share: 50, email: 'tom@greenfield.example', mobile: '0445678901', status: 'in_progress', progress: 50 },
        { name: 'Ana Rossi', role: 'Secretary', share: 0, email: 'ana@greenfield.example', mobile: '0456789012', guarantor: false },
      ]),
      businessFinancials: { turnover: '620000', netProfit: '96000', depreciation: '24000', interestPaid: '6000', addbacks: '8000', financialYearEnd: '2026', yearsTrading: '2', basLodged: true, atoDebt: '18000', atoPlan: true },
      businessAssets: [{ id: 'a1', type: 'vehicles', description: 'Tipper & bobcat', value: '140000' }, { id: 'a2', type: 'cash', description: '', value: '35000' }],
      businessLiabilities: [{ id: 'l1', type: 'equipment', lender: 'Liberty', balance: '72000', limit: '', monthly: '1650', refinance: false }, { id: 'l2', type: 'ato', lender: 'ATO', balance: '18000', limit: '', monthly: '1500', refinance: false }],
    }),
  },
  {
    id: 'bizunsecured',
    label: 'Business — unsecured $80k',
    blurb: 'Harbourline: $80k unsecured working-capital loan. No unsecured commercial policy in the matrix, so the engine sizes it on cash flow and routes it to quote.',
    build: async () => ({
      ...BIZ_BASE, loanType: 'bizunsecured', businessPurpose: 'workingcapital', loanAmount: 80000, loanTerm: 36, business: HARBOURLINE,
      directors: demoDirectors([
        { name: 'Jane Smith', share: 60, email: 'jane@harbourline.example', mobile: '0412345678', status: 'completed', summary: { homeowner: true, residency: 'citizen', age: 41, consents: 4 } },
        { name: 'Michael Chen', share: 40, email: 'michael@harbourline.example', mobile: '0423456789', status: 'invited' },
      ]),
      businessFinancials: { turnover: '1200000', netProfit: '140000', depreciation: '30000', interestPaid: '12000', addbacks: '0', financialYearEnd: '2026', yearsTrading: '7', basLodged: true, atoDebt: '', atoPlan: null },
      businessAssets: [{ id: 'a1', type: 'cash', description: 'Operating account', value: '80000' }],
      businessLiabilities: [{ id: 'l1', type: 'equipment', lender: 'Pepper Money', balance: '40000', limit: '', monthly: '1100', refinance: false }],
    }),
  },
];

/** Land on "Your matches" with every earlier screen in that flow marked complete. */
export function demoNav(flow: Flow): Pick<JourneyPatch, 'currentScreen' | 'completedScreens'> {
  const target = screenIndex('lenders');
  return { currentScreen: target, completedScreens: flowScreens(flow).map(s => s.index).filter(i => i < target) };
}
