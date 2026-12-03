import { memberStorage } from "@/shared/member/memberData";
export const APPLICATION_JOURNEY_STAGES = [
  { id: "application_started", label: "Application started", group: "Application" },
  { id: "application_submitted", label: "Application submitted", group: "Application" },
  { id: "under_review", label: "Application under review", group: "Application" },
  { id: "submitted_to_lender", label: "Submitted to lender", group: "Application" },
  { id: "more_information_needed", label: "More information needed", group: "Lender decision", kind: "action" },
  { id: "new_offer", label: "New offer received", group: "Lender decision", kind: "update" },
  { id: "conditionally_approved", label: "Conditionally approved", group: "Lender decision" },
  { id: "approved", label: "Approved", group: "Lender decision" },
  { id: "contract_offered", label: "Contract offered", group: "Contract and vehicle" },
  { id: "contract_pending_signing", label: "Contract pending signing", group: "Contract and vehicle", kind: "action" },
  { id: "asset_information_needed", label: "Asset information needed", group: "Contract and vehicle", kind: "action" },
  { id: "in_settlement", label: "Application in settlement", group: "Settlement" },
  { id: "settled", label: "Application settled", group: "Settlement" },
] as const;

export type ApplicationJourneyStageId = (typeof APPLICATION_JOURNEY_STAGES)[number]["id"];

export interface ApplicationJourneyRecord {
  applicationId: string;
  currentStageId: ApplicationJourneyStageId;
  updatedAt: string;
  updatedBy: string;
  requestedDocuments: string[];
  requestedAssetDetails: string[];
}

const SAMPLE_KEY = "lumio:application-journey:APP-2024-0847";
let STORAGE_KEY = SAMPLE_KEY;
const UPDATE_EVENT = "lumio:application-journey-updated";

const defaultRecord: ApplicationJourneyRecord = {
  applicationId: "APP-2024-0847",
  currentStageId: "settled",
  updatedAt: "2024-03-20T00:00:00.000Z",
  updatedBy: "Lumio team",
  requestedDocuments: [
    "Two recent payslips",
    "Three months of bank statements",
    "Vehicle purchase invoice",
    "Vehicle VIN or registration",
    "Proof of comprehensive insurance",
  ],
  requestedAssetDetails: ["Vehicle purchase invoice", "VIN or registration", "Proof of comprehensive insurance"],
};

/**
 * Show a signed-in member's own application. The stage starts at "Application started" (or "Application submitted"
 * once they submit in the journey) and is then moved on by the analyst workflow; signing in again keeps that stage.
 */
export function seedApplicationJourney(app: { applicationId: string; productLabel: string; asset: string; submitted: boolean }) {
  STORAGE_KEY = `lumio:application-journey:${app.applicationId}`;
  if (typeof window === "undefined") return;
  let existing: Partial<ApplicationJourneyRecord> | null = null;
  try { existing = JSON.parse(memberStorage().getItem(STORAGE_KEY) ?? "null"); } catch { existing = null; }
  const stage: ApplicationJourneyStageId = existing?.currentStageId && existing.currentStageId !== "application_started"
    ? existing.currentStageId
    : app.submitted ? "application_submitted" : "application_started";
  const next: ApplicationJourneyRecord = {
    ...defaultRecord,
    ...(existing ?? {}),
    applicationId: app.applicationId,
    currentStageId: stage,
    updatedAt: existing?.updatedAt ?? new Date().toISOString(),
    updatedBy: existing?.updatedBy ?? "You",
    requestedDocuments: Array.isArray(existing?.requestedDocuments) ? existing!.requestedDocuments! : [],
    requestedAssetDetails: Array.isArray(existing?.requestedAssetDetails) ? existing!.requestedAssetDetails! : [],
  };
  try { memberStorage().setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* shown for this visit only */ }
  window.dispatchEvent(new Event(UPDATE_EVENT));
}

/** Go back to the sample application (sample dashboard). */
export function showSampleApplicationJourney() {
  STORAGE_KEY = SAMPLE_KEY;
}

export function getApplicationJourney(): ApplicationJourneyRecord {
  if (typeof window === "undefined") return defaultRecord;
  try {
    const stored = memberStorage().getItem(STORAGE_KEY);
    if (!stored) return defaultRecord;
    const parsed = JSON.parse(stored) as Partial<ApplicationJourneyRecord>;
    const knownStage = APPLICATION_JOURNEY_STAGES.some((stage) => stage.id === parsed.currentStageId);
    return {
      ...defaultRecord,
      ...parsed,
      currentStageId: knownStage ? parsed.currentStageId! : defaultRecord.currentStageId,
      requestedDocuments: Array.isArray(parsed.requestedDocuments) ? parsed.requestedDocuments : defaultRecord.requestedDocuments,
      requestedAssetDetails: Array.isArray(parsed.requestedAssetDetails) ? parsed.requestedAssetDetails : defaultRecord.requestedAssetDetails,
    };
  } catch {
    return defaultRecord;
  }
}

/** Called by the analyst status workflow when an application milestone changes. */
export function updateApplicationJourney(
  update: Partial<Omit<ApplicationJourneyRecord, "applicationId" | "updatedAt">> & { updatedBy?: string },
) {
  if (typeof window === "undefined") return;
  const next = { ...getApplicationJourney(), ...update, updatedAt: new Date().toISOString() };
  try {
    memberStorage().setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The live page still updates in this tab even when storage is unavailable.
  }
  window.dispatchEvent(new Event(UPDATE_EVENT));
}

export function subscribeToApplicationJourney(callback: () => void) {
  if (typeof window === "undefined") return () => undefined;
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(UPDATE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(UPDATE_EVENT, callback);
  };
}
