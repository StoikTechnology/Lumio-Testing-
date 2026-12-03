import { assetUrl } from "@/shared/lib/assetUrl";
import AudiQ5 from "@/assets/img/vehicles/audi_q5.jpeg";
import BenzGlc from "@/assets/img/vehicles/benz_glc.jpeg";
import BmwX5 from "@/assets/img/vehicles/bmw_x5.jpeg";
import FordRanger from "@/assets/img/vehicles/ford_ranger.jpeg";
import HyundaiTucson from "@/assets/img/vehicles/hyundai_tucson.jpeg";
import IsuzuDmax from "@/assets/img/vehicles/isuzu_dmax.jpeg";
import KiaEv6 from "@/assets/img/vehicles/kia_ev6.jpeg";
import MazdaCx60 from "@/assets/img/vehicles/mazda_cx60.jpeg";
import MitsubishiOutlander from "@/assets/img/vehicles/mitsubishi_outlander.jpeg";
import MyLoan from "@/assets/img/vehicles/myloan.jpeg";
import TeslaModel3 from "@/assets/img/vehicles/tesla_model3.png";
import TeslaModelY from "@/assets/img/vehicles/tesla_modely.png";
import TeslaCyberTruck from "@/assets/img/vehicles/tesla_cybertruck.png";
import ToyotaHilux from "@/assets/img/vehicles/toyota_hilux.jpeg";
import VolkswagenAmarok from "@/assets/img/vehicles/volkswagen_amarok.jpeg";
import { Vehicle } from "@/features/marketplace/types";

export const vehicleImages = {
  ute: assetUrl(ToyotaHilux),
  suv: assetUrl(MazdaCx60),
  ev: assetUrl(KiaEv6),
  luxury: assetUrl(BmwX5),

  audi_q5: assetUrl(AudiQ5),
  benz_glc: assetUrl(BenzGlc),
  bmw_x5: assetUrl(BmwX5),
  ford_ranger: assetUrl(FordRanger),
  hyundai_tucson: assetUrl(HyundaiTucson),
  isuzu_dmax: assetUrl(IsuzuDmax),
  kia_ev6: assetUrl(KiaEv6),
  mazda_cx60: assetUrl(MazdaCx60),
  mitsubishi_outlander: assetUrl(MitsubishiOutlander),
  myloan: assetUrl(MyLoan),
  toyota_hilux: assetUrl(ToyotaHilux),
  volkswagen_amarok: assetUrl(VolkswagenAmarok),
  tesla_model3: assetUrl(TeslaModel3),
  tesla_modely: assetUrl(TeslaModelY),
  tesla_cybertruck: assetUrl(TeslaCyberTruck),
} as const;

export type VehicleImageKey = keyof typeof vehicleImages;

export function getVehicleImage(vehicle: Vehicle) {
  if (vehicle.photoUrl) return vehicle.photoUrl;
  return vehicleImages[vehicle.img as VehicleImageKey] ?? vehicleImages.ev;
}
