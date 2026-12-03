/**
 * Anika's vehicle recommendations: a deterministic, explainable score over live AutoPass stock.
 * Every reason shown to the customer is derived from listing data and the customer's own stated
 * budget and priorities; no model invents a figure. An LLM may later phrase these reasons, but
 * may not add facts (blueprint section 10; AutoPass docs/ANIKA_MODELS.md).
 */
import { calcPMT } from "@/shared/lib/finance";
import type { Vehicle } from "@/features/marketplace/types";

export type Priority = "family" | "running" | "towing" | "nearby" | "nearlyNew";

export const PRIORITIES: { key: Priority; label: string; icon: string }[] = [
  { key: "family", label: "Family space", icon: "ti-users" },
  { key: "running", label: "Low running costs", icon: "ti-leaf" },
  { key: "towing", label: "Towing and 4x4", icon: "ti-truck" },
  { key: "nearby", label: "Close to Brisbane", icon: "ti-map-pin" },
  { key: "nearlyNew", label: "New or nearly new", icon: "ti-sparkles" },
];

export interface ShopperProfile {
  budget: number; // drive-away dollars
  homeState: string;
  homeCity: string;
  priorities: Priority[];
  rate: number; // indicative % p.a. for repayment estimates
  termMonths: number;
}

/** Defaults taken from the member's Lumio application (vehicle budget about $55k, Brisbane, joint household). */
export const DEFAULT_PROFILE: ShopperProfile = {
  budget: 60000, homeState: "QLD", homeCity: "Brisbane", priorities: ["family", "running"], rate: 7.29, termMonths: 60,
};

export interface Recommendation {
  vehicle: Vehicle;
  score: number;
  monthly: number;
  reasons: string[];
  watch: string[];
  fit: "within" | "stretch" | "over";
}

const isEfficient = (v: Vehicle) => ["Electric", "Hybrid", "PHEV"].includes(v.fuel);
const isFamily = (v: Vehicle) => v.seats >= 5 && /suv|wagon|people/i.test(v.body);
const isTowing = (v: Vehicle) => v.category.some((c) => ["Ute", "4x4"].includes(c)) || v.fuel === "Diesel";
const yearsOld = (v: Vehicle) => new Date().getFullYear() - v.year;

export function recommend(vehicles: Vehicle[], profile: ShopperProfile, limit = 3): Recommendation[] {
  const scored = vehicles.map((v): Recommendation => {
    const reasons: string[] = [];
    const watch: string[] = [];
    let score = 0;

    const fit: Recommendation["fit"] = v.price <= profile.budget ? "within" : v.price <= profile.budget * 1.1 ? "stretch" : "over";
    if (fit === "within") { score += 35; reasons.push(`$${v.price.toLocaleString()} is within your $${profile.budget.toLocaleString()} budget.`); }
    else if (fit === "stretch") { score += 15; watch.push(`$${(v.price - profile.budget).toLocaleString()} over your budget; you'd need a bigger deposit or trade-in.`); }

    const per = profile.priorities.length ? 45 / profile.priorities.length : 0;
    for (const p of profile.priorities) {
      if (p === "family" && isFamily(v)) { score += per; reasons.push(`${v.seats}-seat ${/^[A-Z]+$/.test(v.body) ? v.body : v.body.toLowerCase()} suits a family.`); }
      if (p === "running" && isEfficient(v)) { score += per; reasons.push(`${v.fuel} drivetrain keeps fuel or charging costs down.`); }
      if (p === "towing" && isTowing(v)) { score += per; reasons.push(`${v.body} with ${v.engine || v.fuel.toLowerCase()} power suits towing.`); }
      if (p === "nearby") {
        if (v.state === profile.homeState) { score += per; reasons.push(`Located in ${v.suburb}, ${v.state}: no interstate transport.`); }
        else watch.push(`In ${v.suburb}, ${v.state}: expect a delivery offer to ${profile.homeCity}.`);
      }
      if (p === "nearlyNew" && yearsOld(v) <= 2 && v.odometer < 30000) { score += per; reasons.push(v.odometer < 100 ? "Brand new, delivery kilometres only." : `${yearsOld(v) || "Under 1"} year${yearsOld(v) === 1 ? "" : "s"} old with ${v.odometer.toLocaleString()} km.`); }
    }
    if (!profile.priorities.includes("nearby") && v.state !== profile.homeState) watch.push(`Interstate (${v.state}); transport to ${profile.homeCity} adds cost.`);

    const docs = v.autopass?.documents ?? [];
    const hasEvidence = v.badge === "new" || ["logbook:", "ppsr:"].every((k) => docs.some((d) => d.name.startsWith(k)));
    if (hasEvidence) { score += 10; if (v.badge !== "new") reasons.push("Logbook and PPSR documents are on the listing."); }
    else watch.push("Ask the dealer for the logbook and PPSR certificate.");
    if (v.safetyRating >= 5) score += 5;
    if (v.fuel === "Electric") watch.push("Check home or workplace charging before you commit.");
    if (v.badge === "used" && !docs.some((d) => d.name.startsWith("inspection:"))) watch.push("Used vehicle without a pre-sale inspection report.");

    const monthly = calcPMT(Math.max(0, v.price - 7000), profile.rate, profile.termMonths);
    return { vehicle: v, score: Math.round(Math.min(100, score)), monthly, reasons, watch, fit };
  });
  return scored
    .filter((r) => r.fit !== "over")
    .sort((a, b) => b.score - a.score || a.vehicle.price - b.vehicle.price)
    .slice(0, limit);
}
