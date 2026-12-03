import { calcPMT } from "@/shared/lib/finance";
import { C } from "@/shared/constants/theme";

export const CUSTOMER = {
  approvedAmount: 387400,
  weeklyBudget: Math.round((calcPMT(387400, 6.99, 60) * 12) / 52),
  name: "Moses Okafor",
  initials: "MO",
};

export const MK_BADGE = {
  new: { bg: C.sucBg, c: C.suc, b: C.sucB, label: "New" },
  demo: { bg: C.warnBg, c: C.warn, b: C.warnB, label: "Demo" },
  cert: { bg: C.lvL, c: C.rp, b: C.lv2, label: "Certified" },
  used: { bg: "#F1EFF8", c: C.t3, b: C.border2, label: "Used" },
};

export type BadgeType = keyof typeof MK_BADGE;

export const FUEL_IC = {
  Diesel: "ti-flame",
  Petrol: "ti-flame",
  Electric: "ti-bolt",
  PHEV: "ti-plug-connected",
  Hybrid: "ti-leaf",
};

export const FUEL_COL = {
  Diesel: C.t3,
  Petrol: C.t3,
  Electric: C.suc,
  PHEV: C.suc,
  Hybrid: "#059669",
};

export const STATE_COL = {
  NSW: "#F3E8FF",
  VIC: "#DBEAFE",
  QLD: "#FEF3C7",
  WA: "#D1FAE5",
  SA: "#FCE7F3",
  TAS: "#E0F2FE",
};

export type StateCode = keyof typeof STATE_COL;

export const STATE_TC = {
  NSW: C.rp,
  VIC: C.inf,
  QLD: C.warn,
  WA: C.suc,
  SA: "#BE185D",
  TAS: "#0369A1",
};
