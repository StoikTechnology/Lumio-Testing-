/**
 * Member data imported from the Lumio application journey.
 *
 * The journey (same site, served at ../) saves three records in localStorage as the customer works:
 *   lumio.member.handoff.v1    the customer's answers and the assessment view (lender estimates, labels)
 *   lumio.member.review.v1     the final summary's review sections, exactly as the customer confirmed them
 *   lumio.member.documents.v1  documents uploaded during the journey (names and status only)
 * When the customer signs up or signs in, `buildMemberRecord` turns them into one MemberRecord that every
 * dashboard section reads. In production these come from the Lumio API for the signed-in member instead.
 */

export const HANDOFF_KEY = "lumio.member.handoff.v1";
export const REVIEW_KEY = "lumio.member.review.v1";
export const DOCUMENTS_KEY = "lumio.member.documents.v1";

type Json = Record<string, unknown>;

export interface JourneyHandoff {
  version: number;
  savedAt: string;
  flow: "consumer" | "business" | string;
  applicationId: string | null;
  submitted: boolean;
  answers: Json;
  assessment: Json | null;
}

export interface ReviewField { label: string; value: string; flag: string | null }
export interface ReviewSection { id: string; title: string; sub: string | null; screenId: string | null; fields: ReviewField[] }

export interface MoneyRow { label: string; detail?: string; value: number; monthly?: number; kind: string }

export interface MemberRecord {
  memberId: string;
  createdAt: string;
  importedAt: string | null;
  journeySavedAt: string | null;
  person: {
    firstName: string;
    middleName: string;
    lastName: string;
    fullName: string;
    initials: string;
    email: string;
    mobile: string;
    dob: string;
    age: number | null;
    gender: string;
    residency: string;
    relationship: string;
    household: string;
    dependants: number;
    address: { line: string; suburb: string; state: string; postcode: string; full: string };
    livingSituation: string;
    timeAtAddress: { years: number; months: number };
    employment: { type: string; employer: string; role: string; years: number; months: number; start: string };
  } ;
  income: { rows: MoneyRow[]; annualTotal: number; baseSalary: number; rental: number; other: number };
  expenses: { rows: MoneyRow[]; monthlyTotal: number; rentMonthly: number; benchmarkMonthly: number | null };
  assets: { rows: MoneyRow[]; total: number };
  liabilities: { rows: MoneyRow[]; total: number; monthlyTotal: number };
  /** Equifax score from the credit check in the journey; null until that check runs. */
  credit: { equifax: number | null };
  application: MemberApplication | null;
  business: MemberBusiness | null;
  documents: MemberDocument[];
  review: ReviewSection[];
}

export interface MemberApplication {
  applicationId: string;
  started: string;
  submitted: boolean;
  product: string;
  productLabel: string;
  kind: "vehicle" | "personal" | "business";
  amount: number;
  termMonths: number;
  purpose: string;
  security: string;
  deposit: number;
  balloon: number;
  asset: string;
  vehicle: { year: string; make: string; model: string; badge: string; rego: string; vin: string; condition: string } | null;
  seller: { kind: "dealer" | "private" | ""; name: string; contact: string; phone: string; email: string } | null;
  jointApplicant: { name: string; email: string; mobile: string } | null;
  lender: {
    name: string;
    product: string;
    rate: number | null;
    comparisonRate: number | null;
    weekly: number | null;
    monthly: number | null;
    totalCost: number | null;
    establishmentFee: number | null;
    brokerage: number | null;
    monthlyFee: number | null;
    chosen: boolean;
  } | null;
  lenderCount: number;
  digitalSecurity: ReviewField[];
  loanReview: ReviewField[];
}

export interface MemberBusiness {
  entityName: string;
  tradingName: string;
  structure: string;
  abn: string;
  acn: string;
  abnStatus: string;
  gst: string;
  industry: string;
  size: string;
  address: string;
  timeTrading: string;
  turnover: number;
  netProfit: number;
  earnings: number | null;
  repaymentCover: string;
  assets: MoneyRow[];
  liabilities: MoneyRow[];
  assetsTotal: number;
  liabilitiesTotal: number;
  monthlyRepayments: number;
  directors: { name: string; role: string; share: number | null; email: string; mobile: string; status: string }[];
  review: ReviewSection[];
}

export interface MemberDocument {
  id: string;
  category: "employment" | "income" | "identity" | "kyc" | "insurance" | "invoice" | "bank" | "residential" | "thirdparty";
  name: string;
  file: string;
  status: "verified" | "pending" | "rejected";
  note: string;
  date: string;
}

/* ── helpers ─────────────────────────────────────────────────────────────── */

const str = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");
export const num = (value: unknown) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const title = (value: string) => value.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
const PER_YEAR: Record<string, number> = { weekly: 52, fortnightly: 26, monthly: 12, quarterly: 4, annually: 1, annual: 1, yearly: 1 };

/** Live (the Lumio API): this tab only, so nothing personal outlives the session. Demo: localStorage, shared with the journey. */
export const memberStorage = (): Storage => (window.__LUMIO_CONFIG__?.runtime === "api" ? window.sessionStorage : window.localStorage);

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = memberStorage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const readHandoff = () => {
  const handoff = readJson<JourneyHandoff>(HANDOFF_KEY);
  return handoff && handoff.answers && typeof handoff.answers === "object" ? handoff : null;
};
export const readReview = () => readJson<{ savedAt: string; sections: ReviewSection[] }>(REVIEW_KEY);
const readJourneyDocuments = () => readJson<{ id: string; kind: string; name: string | null; status: string | null; uploadedAt: string | null }[]>(DOCUMENTS_KEY) ?? [];

export const normaliseEmail = (value: string) => value.trim().toLowerCase();
export const normaliseMobile = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("61") && digits.length === 11 ? `0${digits.slice(2)}` : digits;
};
export const formatMobile = (value: string) => {
  const digits = normaliseMobile(value);
  return digits.length === 10 ? `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : value;
};

/** Contact details the customer gave in the journey, used to prefill sign-up and to match their account. */
export function handoffContact(handoff: JourneyHandoff | null) {
  const answers = obj(handoff?.answers);
  return {
    firstName: str(answers.firstName),
    lastName: str(answers.lastName),
    email: str(answers.email),
    mobile: str(answers.mobile),
  };
}

const RESIDENCY: Record<string, string> = { citizen: "Australian citizen", pr: "Permanent resident", permanent: "Permanent resident", nz: "New Zealand citizen", visa: "Visa holder", temporary: "Temporary visa holder" };
const RELATIONSHIP: Record<string, string> = { single: "Single", married: "Married", defacto: "De facto", "de-facto": "De facto", separated: "Separated", divorced: "Divorced", widowed: "Widowed" };
const EMPLOYMENT: Record<string, string> = { "full-time": "Full-time PAYG", "part-time": "Part-time PAYG", casual: "Casual", contract: "Contractor", "self-employed": "Self-employed", "not-employed": "Not employed", retired: "Retired" };
const STRUCTURE: Record<string, string> = { company: "Company", sole: "Sole trader", soletrader: "Sole trader", partnership: "Partnership", trust: "Trust" };
const EXPENSES: Record<string, string> = {
  groceries: "Groceries", utilities: "Utilities and bills", transport: "Transport", education: "Education and childcare",
  health: "Health and insurance", entertainment: "Entertainment", clothing: "Clothing and personal care", other: "Other living costs",
};
const ASSET_TYPES: Record<string, string> = {
  savings: "Savings", realestate: "Property", investments: "Investments", super: "Superannuation", vehicles: "Vehicle", contents: "Household contents",
};
const BUSINESS_ASSET_TYPES: Record<string, string> = { cash: "Cash at bank", vehicles: "Vehicles", equipment: "Plant and equipment", property: "Property", receivables: "Trade receivables", stock: "Stock", other: "Other assets" };
const BUSINESS_DEBT_TYPES: Record<string, string> = { equipment: "Equipment finance", overdraft: "Overdraft", loan: "Business loan", vehicle: "Vehicle finance", ato: "ATO debt", creditcard: "Business credit card", other: "Other debt" };

function parseAddress(full: string) {
  const match = full.match(/^(.*?),\s*([^,]+?)\s+(ACT|NSW|NT|QLD|SA|TAS|VIC|WA)\s+(\d{4})\s*$/i);
  if (!match) return { line: full, suburb: "", state: "", postcode: "", full };
  return { line: match[1].trim(), suburb: match[2].trim(), state: match[3].toUpperCase(), postcode: match[4], full };
}

const monthYear = (date: Date) => date.toLocaleDateString("en-AU", { month: "short", year: "numeric" });
const dayMonthYear = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
};
const reviewField = (sections: ReviewSection[], id: string, label: RegExp) =>
  sections.find((section) => section.id === id)?.fields.find((field) => label.test(field.label))?.value ?? "";

/* ── build ───────────────────────────────────────────────────────────────── */

export function buildMemberRecord(
  base: { memberId: string; createdAt: string; firstName: string; lastName: string; email: string; mobile: string },
  handoff: JourneyHandoff | null,
): MemberRecord {
  const answers = obj(handoff?.answers);
  const assessment = obj(handoff?.assessment);
  const profile = obj(assessment.profile);
  const applicant = obj(profile.applicant);
  const employment = obj(profile.employment);
  const loan = obj(profile.loan);
  const reviewRecord = handoff ? readReview() : null;
  const review = reviewRecord?.sections ?? [];

  /* person */
  const firstName = str(answers.firstName) || base.firstName;
  const middleName = str(answers.middleName);
  const lastName = str(answers.lastName) || base.lastName;
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ") || base.email;
  const initials = `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase() || "L";
  const address0 = obj(arr(answers.addresses)[0]);
  const addressText = str(address0.address);
  const empType = arr(answers.employmentTypes).map(String)[0] ?? "";
  const empRows = arr(obj(answers.empHistory)[empType]);
  const job = obj(empRows[0]);
  const jobMonths = num(job.years) * 12 + num(job.months);
  const start = new Date();
  start.setMonth(start.getMonth() - jobMonths);
  const dobValue = str(answers.dob);

  /* income: the assessment's entries carry yearly amounts and labels */
  const incomeEntries = arr(obj(profile.income).entries).map(obj);
  const incomeRows: MoneyRow[] = incomeEntries.length
    ? incomeEntries.map((entry) => ({ kind: str(entry.type), label: str(entry.label) || title(str(entry.type)), value: num(entry.annual) }))
    : Object.entries(obj(answers.incomeEntries)).map(([type, value]) => {
        const entry = obj(value);
        return { kind: type, label: title(type), value: num(entry.amount) * (PER_YEAR[str(entry.frequency).toLowerCase()] ?? 1) };
      });
  const sumKind = (test: (kind: string) => boolean) => incomeRows.filter((row) => test(row.kind)).reduce((total, row) => total + row.value, 0);
  const baseSalary = sumKind((kind) => /wage|salary|selfemployed|self-employed/.test(kind));
  const rental = sumKind((kind) => /rent/.test(kind));
  const annualTotal = incomeRows.reduce((total, row) => total + row.value, 0);

  /* expenses (monthly) */
  const expenseRows: MoneyRow[] = Object.entries(obj(answers.expenses))
    .map(([key, value]) => ({ kind: key, label: EXPENSES[key] ?? title(key), value: num(value) }))
    .filter((row) => row.value > 0);
  const rentMonthly = num(obj(profile.expenses).rentMonthly);
  const benchmarkText = reviewField(review, "expenses", /benchmark/i);

  /* assets */
  const assetFlags = obj(answers.assets);
  const assetRows: MoneyRow[] = [];
  Object.entries(obj(answers.assetsData)).forEach(([type, group]) => {
    if (!assetFlags[type]) return;
    Object.values(obj(obj(group).items)).forEach((value) => {
      const item = obj(value);
      const amount = num(item.marketValue ?? item.currentValue ?? item.value ?? item.balance ?? item.amount);
      const vehicleName = [str(item.year), str(item.make), str(item.model)].filter(Boolean).join(" ");
      const label = str(item.address) || str(item.description) || vehicleName || str(item.institution) || str(item.fund) || str(item.name) || ASSET_TYPES[type] || title(type);
      if (amount > 0 || label) assetRows.push({ kind: type, label, detail: ASSET_TYPES[type] ?? title(type), value: amount });
    });
  });

  /* liabilities: the assessment's list has lender, balance, limit and monthly repayment */
  const liabilityRows: MoneyRow[] = arr(profile.liabilities).map(obj).map((item) => ({
    kind: str(item.type),
    label: [str(item.label) || title(str(item.type)), str(item.lender)].filter(Boolean).join(", "),
    detail: [num(item.limit) > 0 ? `Limit $${num(item.limit).toLocaleString("en-AU")}` : "", item.consolidate ? "To be paid out by this loan" : ""].filter(Boolean).join(" · "),
    value: num(item.balance),
    monthly: num(item.monthly),
  }));

  /* application */
  let application: MemberApplication | null = null;
  if (handoff && (num(answers.loanAmount) > 0 || str(answers.loanType))) {
    const cards = arr(assessment.cards).map(obj);
    const chosenId = str(answers.selectedLender);
    const chosen = chosenId ? cards.find((card) => str(card.id) === chosenId) : undefined;
    const card = chosen ?? cards.find((item) => item.best === true) ?? cards[0];
    const vehicle = obj(answers.vehicle);
    const hasVehicle = Object.keys(vehicle).length > 0;
    const product = str(loan.product) || str(answers.loanType);
    const isBusiness = loan.isBusiness === true || handoff.flow === "business";
    const isVehicle = /vehicle|car|motor|ute|caravan|bike/.test(product) || hasVehicle || answers.vehicleFound === true;
    const vehicleName = [str(vehicle.year), str(vehicle.make), str(vehicle.model), str(vehicle.badge), str(vehicle.series)].filter(Boolean).join(" ");
    const seller = obj(answers.privateSeller);
    const dealer = obj(answers.dealer ?? answers.dealership);
    const joint = obj(answers.joint);
    const loanReview = review.find((section) => section.id === "loan")?.fields ?? [];
    const sellerKind = str(answers.purchaseType) === "private" ? "private" : str(answers.purchaseType) === "dealer" ? "dealer" : "";
    application = {
      applicationId: handoff.applicationId || `APP-${new Date(base.createdAt).getFullYear()}-${base.memberId.slice(-4)}`,
      started: dayMonthYear(handoff.savedAt) || dayMonthYear(new Date()),
      submitted: handoff.submitted,
      product,
      productLabel: str(loan.productLabel) || title(product),
      kind: isBusiness ? "business" : isVehicle ? "vehicle" : "personal",
      amount: num(loan.amount) || num(answers.loanAmount),
      termMonths: num(loan.termMonths) || num(answers.loanTerm),
      purpose: str(loan.purposeLabel) || reviewField(review, "loan", /^purpose/i) || title(str(answers.purpose)),
      security: reviewField(review, "loan", /^security/i) || (loan.secured === true ? "Secured" : loan.secured === false ? "Unsecured" : ""),
      deposit: num(loan.deposit),
      balloon: num(loan.balloon),
      asset: vehicleName || (isVehicle ? `${title(str(answers.vehicleCondition) || "")} vehicle`.trim() + (answers.vehicleFound === true ? " · vehicle found" : " · still choosing") : str(loan.purposeLabel) || title(product)),
      vehicle: hasVehicle
        ? { year: str(vehicle.year), make: str(vehicle.make), model: str(vehicle.model), badge: str(vehicle.badge), rego: str(vehicle.rego), vin: str(vehicle.vin), condition: title(str(answers.vehicleCondition)) }
        : null,
      seller: sellerKind
        ? {
            kind: sellerKind,
            name: sellerKind === "private" ? str(seller.fullName) || str(seller.name) : str(dealer.name) || reviewField(review, "loan", /^dealership/i),
            contact: sellerKind === "private" ? "" : str(dealer.salesperson) || reviewField(review, "loan", /^salesperson$/i),
            phone: sellerKind === "private" ? str(seller.phone) : str(dealer.phone) || reviewField(review, "loan", /salesperson's phone/i),
            email: sellerKind === "private" ? str(seller.email) : str(dealer.email) || reviewField(review, "loan", /salesperson's email/i),
          }
        : null,
      jointApplicant: answers.jointApplicant === true && str(joint.name) ? { name: str(joint.name), email: str(joint.email), mobile: str(joint.mobile) } : null,
      lender: card
        ? {
            name: str(card.displayName),
            product: str(card.product),
            rate: num(card.rateNum) || null,
            comparisonRate: num(card.compNum) || null,
            weekly: num(card.weekly) || null,
            monthly: num(card.weekly) ? (num(card.weekly) * 52) / 12 : null,
            totalCost: num(card.totalCost) || null,
            establishmentFee: num(card.estFee) || null,
            brokerage: num(card.brokerageNum) || null,
            monthlyFee: card.monthlyFee == null ? null : num(card.monthlyFee),
            chosen: Boolean(chosen),
          }
        : null,
      lenderCount: cards.length,
      digitalSecurity: review.find((section) => section.id === "digital")?.fields ?? [],
      loanReview,
    };
  }

  /* business */
  let business: MemberBusiness | null = null;
  const biz = obj(answers.business);
  if (handoff && (str(biz.entityName) || str(biz.abn))) {
    const bizView = obj(obj(assessment.business).profile);
    const financials = obj(answers.businessFinancials);
    const bizAssets: MoneyRow[] = arr(answers.businessAssets).map(obj).map((item) => ({
      kind: str(item.type), label: str(item.description) || BUSINESS_ASSET_TYPES[str(item.type)] || title(str(item.type)), detail: BUSINESS_ASSET_TYPES[str(item.type)] ?? title(str(item.type)), value: num(item.value),
    }));
    const bizDebts: MoneyRow[] = arr(answers.businessLiabilities).map(obj).map((item) => ({
      kind: str(item.type), label: [BUSINESS_DEBT_TYPES[str(item.type)] ?? title(str(item.type)), str(item.lender)].filter(Boolean).join(", "),
      detail: num(item.limit) ? `Limit $${num(item.limit).toLocaleString("en-AU")}` : "", value: num(item.balance), monthly: num(item.monthly),
    }));
    const earningsText = reviewField(review, "financials", /yearly earnings/i);
    business = {
      entityName: str(biz.entityName),
      tradingName: str(biz.tradingName),
      structure: STRUCTURE[str(biz.structure)] ?? title(str(biz.structure)),
      abn: str(biz.abn),
      acn: str(biz.acn),
      abnStatus: str(biz.abnStatus) || str(bizView.abnStatus),
      gst: reviewField(review, "business", /gst/i) || (biz.gstRegistered === true ? "Registered" : biz.gstRegistered === false ? "Not registered" : ""),
      industry: str(bizView.industry) || str(biz.industry),
      size: reviewField(review, "business", /^size/i) || [str(bizView.employees) && `${str(bizView.employees)} staff`, str(bizView.turnoverBand)].filter(Boolean).join(" · "),
      address: [str(biz.address), str(biz.state), str(biz.postcode)].filter(Boolean).join(" "),
      timeTrading: reviewField(review, "business", /time trading/i) || (num(financials.yearsTrading) ? `${num(financials.yearsTrading)} years` : ""),
      turnover: num(financials.turnover),
      netProfit: num(financials.netProfit),
      earnings: earningsText ? num(earningsText) : null,
      repaymentCover: reviewField(review, "financials", /repayment cover/i),
      assets: bizAssets,
      liabilities: bizDebts,
      assetsTotal: num(bizView.assetsTotal) || bizAssets.reduce((total, row) => total + row.value, 0),
      liabilitiesTotal: num(bizView.liabTotal) || bizDebts.reduce((total, row) => total + row.value, 0),
      monthlyRepayments: num(bizView.existingMonthly) || bizDebts.reduce((total, row) => total + (row.monthly ?? 0), 0),
      directors: arr(answers.directors).map(obj).map((item) => {
        const summary = obj(item.summary);
        return {
          name: str(item.name),
          role: str(item.role) || "Director",
          share: item.shareholding != null ? num(item.shareholding) : item.share != null ? num(item.share) : null,
          email: str(item.email),
          mobile: str(item.mobile),
          status: str(item.status) === "completed" ? "Private profile completed" : str(item.status) ? title(str(item.status)) : summary.consents ? "Private profile completed" : "Invited",
        };
      }),
      review: review.filter((section) => ["business", "directors", "financials"].includes(section.id) || section.screenId === "businessal"),
    };
  }

  /* documents */
  const today = dayMonthYear(new Date());
  const documents: MemberDocument[] = [];
  arr(answers.payslips).map(obj).forEach((payslip, index) => {
    const name = str(payslip.fileName) || `Payslip ${index + 1}`;
    documents.push({
      id: `payslip-${index}`, category: "income", name: `Payslip ${index + 1}`, file: name,
      status: str(payslip.status) === "verified" ? "verified" : str(payslip.status) === "rejected" ? "rejected" : "pending",
      note: str(payslip.status) === "extracted" ? "Read by Anika during your application · waiting for analyst review" : "Uploaded during your application",
      date: today,
    });
  });
  const CATEGORY: Record<string, MemberDocument["category"]> = {
    payslip: "income", payslips: "income", tax_return: "income", noa: "income", bank_statement: "bank", bank: "bank", id: "identity", licence: "identity",
    passport: "identity", medicare: "identity", rates: "residential", lease: "residential", invoice: "invoice", insurance: "insurance", super_stmt: "income",
    contract: "employment", employment: "employment", bas: "income", financials: "income",
  };
  readJourneyDocuments().forEach((doc, index) => {
    const kind = str(doc.kind).toLowerCase();
    if (documents.some((existing) => existing.file === (doc.name ?? ""))) return;
    documents.push({
      id: doc.id || `doc-${index}`, category: CATEGORY[kind] ?? "thirdparty", name: title(kind || "Document"), file: doc.name || `${kind || "document"}.pdf`,
      status: doc.status === "verified" ? "verified" : doc.status === "rejected" ? "rejected" : "pending",
      note: "Uploaded during your application", date: doc.uploadedAt ? dayMonthYear(doc.uploadedAt) : today,
    });
  });
  Object.entries(obj(answers.uploadedDocs)).forEach(([kind, uploaded]) => {
    if (!uploaded || documents.some((doc) => doc.category === (CATEGORY[kind] ?? "thirdparty"))) return;
    documents.push({ id: `uploaded-${kind}`, category: CATEGORY[kind] ?? "thirdparty", name: title(kind), file: `${kind}.pdf`, status: "pending", note: "Uploaded during your application", date: today });
  });

  return {
    memberId: base.memberId,
    createdAt: base.createdAt,
    importedAt: handoff ? new Date().toISOString() : null,
    journeySavedAt: handoff?.savedAt ?? null,
    person: {
      firstName, middleName, lastName, fullName, initials,
      email: str(answers.email) || base.email,
      mobile: formatMobile(str(answers.mobile) || base.mobile),
      dob: dobValue ? dayMonthYear(dobValue) : "",
      age: applicant.age != null ? num(applicant.age) : null,
      gender: title(str(answers.gender)),
      residency: reviewField(review, "profile", /^residency/i) || RESIDENCY[str(answers.residency)] || title(str(answers.residency)),
      relationship: RELATIONSHIP[str(answers.relationshipStatus)] ?? title(str(answers.relationshipStatus)),
      household: answers.jointApplicant === true ? "Joint application" : applicant.isCouple === true ? "Couple" : "Single",
      dependants: num(answers.dependants),
      address: parseAddress(addressText),
      livingSituation: str(applicant.livingLabel) || reviewField(review, "profile", /living situation/i) || title(str(answers.livingStatus)),
      timeAtAddress: { years: num(address0.years), months: num(address0.months) },
      employment: {
        type: EMPLOYMENT[empType] ?? (reviewField(review, "profile", /^employment$/i) || title(empType)),
        employer: str(job.employer) || str(employment.employer),
        role: str(job.role) || str(employment.role),
        years: num(job.years), months: num(job.months),
        start: jobMonths ? monthYear(start) : "",
      },
    },
    income: { rows: incomeRows, annualTotal, baseSalary, rental, other: Math.max(0, annualTotal - baseSalary - rental) },
    expenses: {
      rows: expenseRows,
      monthlyTotal: num(obj(profile.expenses).declaredMonthly) || expenseRows.reduce((total, row) => total + row.value, 0),
      rentMonthly,
      benchmarkMonthly: benchmarkText ? num(benchmarkText) : null,
    },
    assets: { rows: assetRows, total: assetRows.reduce((total, row) => total + row.value, 0) },
    liabilities: {
      rows: liabilityRows,
      total: liabilityRows.reduce((total, row) => total + row.value, 0),
      monthlyTotal: liabilityRows.reduce((total, row) => total + (row.monthly ?? 0), 0),
    },
    credit: { equifax: num(answers.bureauScore) || null },
    application,
    business,
    documents,
    review,
  };
}

/** Australian resident tax for a yearly income (2025–26 rates, plus 2% Medicare levy), for estimates only. */
export function estimateTax(income: number) {
  const brackets: [number, number, number][] = [[190000, 51638, 0.45], [135000, 31288, 0.37], [45000, 4288, 0.3], [18200, 0, 0.16]];
  const base = brackets.find(([threshold]) => income > threshold);
  const tax = base ? base[1] + (income - base[0]) * base[2] : 0;
  return Math.round(tax + income * 0.02);
}

/**
 * The member's monthly position for the dashboard's estimates. Debts the member chose to pay out with this loan are
 * left out of existing repayments; credit cards with no repayment entered use 3.8% of the limit, a common lender rule.
 */
export function memberFinances(member: MemberRecord) {
  const grossIncome = member.income.annualTotal;
  const tax = estimateTax(grossIncome);
  const netIncome = grossIncome - tax;
  const monthlyTakeHome = Math.round(netIncome / 12);
  const livingCosts = Math.round(Math.max(member.expenses.monthlyTotal, member.expenses.benchmarkMonthly ?? 0));
  const housing = Math.round(member.expenses.rentMonthly);
  const commitments = member.liabilities.rows
    .filter((row) => !/to be paid out/i.test(row.detail ?? ""))
    .map((row) => {
      const limit = num((row.detail ?? "").match(/Limit \$([\d,]+)/)?.[1] ?? 0);
      const monthly = row.monthly && row.monthly > 0 ? row.monthly : /credit card/i.test(row.label) && limit ? limit * 0.038 : 0;
      return { label: row.label, monthly: Math.round(monthly) };
    })
    .filter((row) => row.monthly > 0);
  const repayments = commitments.reduce((total, row) => total + row.monthly, 0);
  const monthlySurplus = monthlyTakeHome - livingCosts - housing - repayments;
  const estimatedPower = Math.max(0, Math.round(monthlySurplus * 4.8 * 12));
  const newLoanMonthly = member.application?.lender?.monthly ?? 0;
  return {
    grossIncome, tax, netIncome, monthlyTakeHome, livingCosts, housing, commitments, repayments, monthlySurplus, estimatedPower,
    debtToIncome: monthlyTakeHome > 0 ? Math.round(((repayments + housing) / monthlyTakeHome) * 100) : 0,
    surplusRatio: monthlyTakeHome > 0 ? Math.round((monthlySurplus / monthlyTakeHome) * 100) : 0,
    newLoanMonthly,
    surplusAfterNewLoan: monthlySurplus - newLoanMonthly,
    netWorth: member.assets.total - member.liabilities.total,
  };
}
