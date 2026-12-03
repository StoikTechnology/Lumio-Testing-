import { C } from "@/shared/constants/theme";
import {
  BadgeCheck, BriefcaseBusiness, Building2, CalendarDays, CarFront,
  ChartNoAxesColumnIncreasing, Check, CircleDollarSign, CircleDot, Clock3,
  CalendarSync, CreditCard, Flag, GraduationCap, Hash, Heart, House, IdCard, Landmark, Mail,
  MapPin, Phone, PiggyBank, ReceiptText, UserRound, UsersRound, Wallet,
  Mars, Venus, type LucideIcon,
} from "lucide-react";

const ROW_ICONS: Record<string, LucideIcon> = {
  "ti-user": UserRound,
  "ti-calendar": CalendarDays,
  "ti-gender-male": Mars,
  "ti-gender-female": Venus,
  "ti-flag": Flag,
  "ti-heart": Heart,
  "ti-home": House,
  "ti-users": UsersRound,
  "ti-phone": Phone,
  "ti-mail": Mail,
  "ti-map-pin": MapPin,
  "ti-building": Building2,
  "ti-building-skyscraper": Building2,
  "ti-clock": Clock3,
  "ti-briefcase": BriefcaseBusiness,
  "ti-id-badge-2": IdCard,
  "ti-cpu": ChartNoAxesColumnIncreasing,
  "ti-certificate": BadgeCheck,
  "ti-cash": CircleDollarSign,
  "ti-home-dollar": House,
  "ti-car": CarFront,
  "ti-piggy-bank": PiggyBank,
  "ti-chart-bar": ChartNoAxesColumnIncreasing,
  "ti-credit-card": CreditCard,
  "ti-building-bank": Landmark,
  "ti-hash": Hash,
  "ti-calendar-repeat": CalendarSync,
  "ti-check": Check,
  "ti-school": GraduationCap,
  ac: Landmark,
  r: ReceiptText,
  g: Wallet,
};

interface RowProps {
  label: string;
  value: string | number;
  icon?: string;
  vc?: string;
}

export const Row = ({ label, value, icon, vc }: RowProps) => {
  const Icon = icon ? ROW_ICONS[icon] : undefined;
  return (
  <div
    className="profile-data-row"
    style={{ color: C.t1 }}
  >
    <span className="profile-row-icon" aria-hidden="true">
      {icon ? (Icon ? <Icon size={15} strokeWidth={2.1} /> : <CircleDot size={14} strokeWidth={2} />) : null}
    </span>
    <span className="profile-row-label">{label}</span>
    <span
      className="profile-row-value"
      style={{
        color: vc || C.t1,
      }}
    >
      {value}
    </span>
  </div>
  );
};
