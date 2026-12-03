/**
 * Example data for the joint vehicle-loan application shown on My Loans.
 *
 * All figures are illustrative and line up with each other: the vehicle comes from the
 * marketplace stock list, the amount financed is price − deposit + financed fees, and the
 * repayment is calculated, not typed. Dates follow the dashboard's demo clock (6 Jun 2025).
 *
 * In production this object is returned by the Application & Journey API
 * (GET /applications/:id) and the co-applicant section by GET /applications/:id/applicants,
 * filtered server-side to what the co-applicant has agreed to share.
 */
import { calcPMT } from "@/shared/lib/finance";
import { VEHICLES } from "@/features/marketplace/data/vehicles";
import { vehicleImages } from "@/features/marketplace/data/imageMap";

export type TaskStatus = "done" | "in_progress" | "not_started";

export interface ApplicantTask {
  id: string;
  label: string;
  /** Short, non-sensitive hint the other applicant may see (never figures or document contents). */
  hint: string;
  status: TaskStatus;
}

export interface Applicant {
  id: string;
  role: "Primary applicant" | "Co-applicant";
  firstName: string;
  lastName: string;
  relationship?: string;
  isYou: boolean;
  submittedAt?: string;
  lastActiveAt: string;
  /** Co-applicant chose to share step-level progress with the primary applicant. */
  sharesProgress: boolean;
  /** Co-applicant allows reminders from the other applicant. */
  acceptsReminders: boolean;
  /** Masked contact points, as the API returns them. Full values never reach the other applicant's browser. */
  maskedMobile?: string;
  maskedEmail?: string;
  timeZone: string;
  tasks: ApplicantTask[];
}

export type PurchaseSource = "dealer" | "private";

const tucson = VEHICLES.find((v) => v.make === "Hyundai" && v.model === "Tucson")!;

const vehiclePrice = tucson.price; // $54,990 drive-away, from marketplace stock
const deposit = 7000;
const establishmentFee = 495; // financed
const ppsrFee = 3.4; // financed
const amountFinanced = vehiclePrice - deposit + establishmentFee + ppsrFee;
const rate = 7.29; // fixed, p.a.
const termMonths = 60;
const monthlyAccountFee = 10;

export const APPLICATION = {
  id: "APP-2025-1108",
  product: "Secured vehicle loan (consumer)",
  purpose: "Purchase of a family car",
  type: "Joint application" as const,
  startedAt: "2025-06-02T09:14:00+10:00",
  lender: { name: "Pepper Money", approvalLikelihood: 82, product: "Car Loan · Tier A" },
  analyst: { name: "Sarah Anderson", role: "Senior Finance Analyst" },
  loan: {
    vehiclePrice,
    deposit,
    establishmentFee,
    ppsrFee,
    amountFinanced,
    rate,
    comparisonRate: 7.98, // example only; final comparison rate comes from the lender quote
    termMonths,
    balloon: 0,
    monthlyAccountFee,
    monthlyRepayment: calcPMT(amountFinanced, rate, termMonths),
  },
  vehicle: {
    year: tucson.year,
    make: tucson.make,
    model: tucson.model,
    variant: tucson.variant,
    condition: tucson.km === 0 ? "New" : "Used",
    odometer: tucson.odometer,
    fuel: tucson.fuel,
    transmission: tucson.trans,
    body: tucson.body,
    colour: tucson.color,
    seats: tucson.seats,
    engine: tucson.engine,
    power: tucson.power,
    safetyRating: tucson.safetyRating,
    features: tucson.features.slice(0, 6),
    image: vehicleImages.hyundai_tucson,
    ppsr: tucson.ppsr,
    seller: {
      kind: "dealer" as PurchaseSource,
      name: `${tucson.dealer} ${tucson.suburb}`,
      location: `${tucson.suburb}, ${tucson.state}`,
      phone: tucson.dealerPhone,
      email: tucson.dealerEmail,
    },
  },
};

export const APPLICANTS: Applicant[] = [
  {
    id: "mbr_00847",
    role: "Primary applicant",
    firstName: "Moses",
    lastName: "Okafor",
    isYou: true,
    submittedAt: "2025-06-03T20:41:00+10:00",
    lastActiveAt: "2025-06-06T08:05:00+10:00",
    sharesProgress: true,
    acceptsReminders: true,
    timeZone: "Australia/Brisbane",
    tasks: [
      { id: "personal", label: "Personal details", hint: "Name, address, residency", status: "done" },
      { id: "identity", label: "Identity check", hint: "Driver licence via DVS", status: "done" },
      { id: "income", label: "Employment and income", hint: "Employer, payslips", status: "done" },
      { id: "expenses", label: "Living expenses", hint: "Monthly household costs", status: "done" },
      { id: "bank", label: "Bank statements", hint: "Secure bank connection", status: "done" },
      { id: "consent", label: "Credit check consent", hint: "Privacy and credit guide", status: "done" },
      { id: "declare", label: "Declarations and submit", hint: "Review and sign", status: "done" },
    ],
  },
  {
    id: "mbr_00912",
    role: "Co-applicant",
    firstName: "Amara",
    lastName: "Okafor",
    relationship: "Spouse",
    isYou: false,
    lastActiveAt: "2025-06-04T19:42:00+10:00",
    sharesProgress: true,
    acceptsReminders: true,
    maskedMobile: "04•• ••• 679",
    maskedEmail: "a•••••@email.com",
    timeZone: "Australia/Brisbane",
    tasks: [
      { id: "personal", label: "Personal details", hint: "Name, address, residency", status: "done" },
      { id: "identity", label: "Identity check", hint: "Driver licence via DVS", status: "done" },
      { id: "income", label: "Employment and income", hint: "Two recent payslips still needed", status: "in_progress" },
      { id: "expenses", label: "Living expenses", hint: "Monthly household costs", status: "not_started" },
      { id: "bank", label: "Bank statements", hint: "Secure bank connection", status: "not_started" },
      { id: "consent", label: "Credit check consent", hint: "Privacy and credit guide", status: "not_started" },
      { id: "declare", label: "Declarations and submit", hint: "Review and sign", status: "not_started" },
    ],
  },
];

/** Lumio-side stages after both applicants submit. */
export const APPLICATION_STAGES = [
  "Both applicants submit",
  "Lumio review",
  "Lender review",
  "Decision",
  "Contract and settlement",
] as const;
