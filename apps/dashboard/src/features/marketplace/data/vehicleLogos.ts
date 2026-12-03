import { assetUrl } from "@/shared/lib/assetUrl";
import AudiLogo from "@/assets/img/vehicleLogos/audi.png";
import BenzLogo from "@/assets/img/vehicleLogos/benz.svg";
import BMWLogo from "@/assets/img/vehicleLogos/bmw.png";
import FordLogo from "@/assets/img/vehicleLogos/ford.png";
import HyundaiLogo from "@/assets/img/vehicleLogos/hyundai.png";
import IsuzuLogo from "@/assets/img/vehicleLogos/isuzu.png";
import KiaLogo from "@/assets/img/vehicleLogos/kia.png";
import MazdaLogo from "@/assets/img/vehicleLogos/mazda.png";
import MitsubishiLogo from "@/assets/img/vehicleLogos/mitsubishi.webp";
import TeslaLogo from "@/assets/img/vehicleLogos/tesla.png";
import ToyotaLogo from "@/assets/img/vehicleLogos/toyota.png";
import VolkswagenLogo from "@/assets/img/vehicleLogos/volkswagen.webp";
import LexusLogo from "@/assets/img/vehicleLogos/lexus.svg";
import GeelyLogo from "@/assets/img/vehicleLogos/geely.svg";
import BYDLogo from "@/assets/img/vehicleLogos/byd.svg";

export const brandLogos = {
  Audi: assetUrl(AudiLogo),
  BMW: assetUrl(BMWLogo),
  Ford: assetUrl(FordLogo),
  Hyundai: assetUrl(HyundaiLogo),
  Isuzu: assetUrl(IsuzuLogo),
  Lexus: assetUrl(LexusLogo),
  Geely: assetUrl(GeelyLogo),
  BYD: assetUrl(BYDLogo),
  Kia: assetUrl(KiaLogo),
  Mazda: assetUrl(MazdaLogo),
  "Mercedes-Benz": assetUrl(BenzLogo),
  Mitsubishi: assetUrl(MitsubishiLogo),
  Tesla: assetUrl(TeslaLogo),
  Toyota: assetUrl(ToyotaLogo),
  Volkswagen: assetUrl(VolkswagenLogo),
} as const;

export type BrandLogoKey = keyof typeof brandLogos;

export function getVehicleLogo(make: string) {
  return brandLogos[make as BrandLogoKey];
}
