/**
 * Maps AutoPass listings onto the showroom's existing Vehicle shape so the current cards, filters,
 * detail modal and finance calculator keep working unchanged. Fields AutoPass doesn't hold
 * (views, power, safety rating) fall back to the matching showroom record or a neutral value.
 */
import { VEHICLES } from "@/features/marketplace/data/vehicles";
import type { Vehicle, FuelType } from "@/features/marketplace/types";
import type { BadgeType, StateCode } from "@/features/marketplace/constants";
import type { ApVehicle } from "./types";

const STATES: StateCode[] = ["NSW", "VIC", "QLD", "WA", "SA", "TAS"] as StateCode[];

function fuelOf(f: string): FuelType {
  const x = f.toLowerCase();
  if (x.includes("electric")) return "Electric";
  if (x.includes("plug") || x.includes("phev")) return "PHEV";
  if (x.includes("hybrid")) return "Hybrid";
  if (x.includes("diesel")) return "Diesel";
  return "Petrol";
}
function stateOf(location: string): StateCode {
  return (STATES.find((s) => new RegExp(`\\b${s}\\b`).test(location)) ?? "NSW") as StateCode;
}
function badgeOf(v: ApVehicle): BadgeType {
  return v.condition === "New" ? "new" : v.condition === "Demonstrator" ? "demo" : v.documents.some((d) => d.name.startsWith("inspection:")) ? "cert" : "used";
}
/** Stable numeric id for components that key on a number. */
function numericId(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export function toShowroomVehicle(v: ApVehicle): Vehicle {
  const base = VEHICLES.find((x) => x.make === v.make && x.model === v.model && x.year === v.year);
  const fuel = fuelOf(v.fuel);
  const category = new Set<string>(base?.category ?? []);
  if (/ute/i.test(v.body)) category.add("Ute");
  if (/suv/i.test(v.body)) category.add("SUV");
  if (fuel === "Electric") category.add("Electric");
  if (fuel === "Hybrid" || fuel === "PHEV") category.add("Hybrid");
  const suburb = v.location.replace(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/, "").trim();
  return {
    id: base?.id ?? numericId(v.id),
    year: v.year, make: v.make, model: v.model, variant: v.variant, price: Math.round(v.price_cents / 100),
    badge: badgeOf(v), hot: base?.hot ?? false, views: base?.views ?? 0, days: base?.days ?? 0,
    finance: base?.finance ?? { rate: 7.49, balloon: 0 },
    anikaScore: base?.anikaScore ?? 70, anikaNotes: base?.anikaNotes ?? "",
    odometer: v.odometer, fuel, trans: base?.trans ?? "Automatic", engine: v.engine || base?.engine || "", power: base?.power ?? "",
    torque: base?.torque ?? "", body: v.body, color: base?.color ?? "", seats: base?.seats ?? 5, origin: base?.origin ?? "",
    safetyRating: base?.safetyRating ?? 0, features: v.extras.length ? v.extras : base?.features ?? [],
    dealer: v.dealership, dealerPhone: base?.dealerPhone ?? "", dealerEmail: base?.dealerEmail ?? "", suburb, state: stateOf(v.location),
    serviceUrl: base?.serviceUrl ?? "", img: base?.img ?? "ev", photoUrl: v.photos[0], km: v.odometer, category: [...category],
    ppsr: "clear", autopass: v,
  };
}
