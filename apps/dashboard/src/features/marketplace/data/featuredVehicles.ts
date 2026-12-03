import { VEHICLES } from "@/features/marketplace/data/vehicles";
import { Vehicle } from "@/features/marketplace/types";

export interface FeaturedVehicleConfig {
  vehicleId: number;
  priority: number;
  campaign: string;
}

export const FEATURED_VEHICLE_CONFIG: FeaturedVehicleConfig[] = [
  { vehicleId: 13, priority: 1, campaign: "Tesla" },
  { vehicleId: 4, priority: 2, campaign: "Tesla" },
  { vehicleId: 14, priority: 3, campaign: "Tesla" },
];

export const FEATURED_VEHICLES: Vehicle[] = FEATURED_VEHICLE_CONFIG.slice()
  .sort((a, b) => a.priority - b.priority)
  .map((item) => VEHICLES.find((vehicle) => vehicle.id === item.vehicleId))
  .filter((vehicle): vehicle is Vehicle => Boolean(vehicle));
