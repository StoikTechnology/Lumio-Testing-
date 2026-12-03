import { BadgeType, StateCode } from "@/features/marketplace/constants";
import type { ApVehicle } from "@/features/marketplace/autopass/types";

export interface VehicleFinance {
  rate: number;
  balloon: number;
}

export type PpsrStatus = "clear" | "written-off" | "finance";

export type FuelType = "Petrol" | "Diesel" | "Hybrid" | "PHEV" | "Electric";

export interface Vehicle {
  // Identity
  id: number;
  // Basic
  year: number;
  make: string;
  model: string;
  variant: string;
  price: number;
  // Marketplace
  badge: BadgeType;
  hot: boolean;
  views: number;
  days: number;
  //Finance
  finance: VehicleFinance;
  // AI
  anikaScore: number;
  anikaNotes: string;
  // Vehicle Specs
  odometer: number;
  fuel: FuelType;
  trans: string;
  engine: string;
  power: string;
  torque: string;
  body: string;
  color: string;
  seats: number;
  origin: string;
  safetyRating: number;
  // Features
  features: string[];
  // Dealer
  dealer: string;
  dealerPhone: string;
  dealerEmail: string;
  suburb: string;
  state: StateCode;
  serviceUrl: string;

  img: string;
  km: number;
  category: string[];
  ppsr: PpsrStatus;
  /** Photo URL from AutoPass; takes priority over the bundled image key. */
  photoUrl?: string;
  /** The AutoPass listing behind this card (stock id, dealer org, VIN, documents). */
  autopass?: ApVehicle;
}
