const validityMs = 24 * 60 * 60 * 1000;

export function readDemoIdentity(applicationId) {
  if (!applicationId) return null;
  try {
    const record = JSON.parse(sessionStorage.getItem(`lumio.identity.${applicationId}`));
    if (!record || !Number.isFinite(record.expiresAt)) return null;
    if (record.status === "pending" && Date.now() >= record.expiresAt) {
      return { ...record, status: "expired" };
    }
    return record;
  } catch {
    return null;
  }
}

export function issueDemoIdentity(applicationId) {
  if (!applicationId) throw new Error("Save your application before starting identity verification.");
  const record = { status: "pending", expiresAt: Date.now() + validityMs, token: crypto.randomUUID() };
  sessionStorage.setItem(`lumio.identity.${applicationId}`, JSON.stringify(record));
  return record;
}

export function completeDemoIdentity(applicationId, token) {
  const record = readDemoIdentity(applicationId);
  if (record?.status !== "pending" || record.token !== token) {
    throw new Error("This verification link has expired or been replaced. Request a new link.");
  }
  const completed = { ...record, status: "verified" };
  sessionStorage.setItem(`lumio.identity.${applicationId}`, JSON.stringify(completed));
  return completed;
}
