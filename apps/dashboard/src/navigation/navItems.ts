import { PageKey } from "@/navigation/pageMap";

export interface NavItem {
  k: PageKey;
  i: string;
  badge?: number;
}

export interface BottomNavItem {
  k: PageKey | "Menu";
  i: string;
  badge?: number;
}

export const NAV_ITEMS: NavItem[] = [
  { k: "Notifications", i: "ti-bell", badge: 3 },
  { k: "Overview", i: "ti-layout-dashboard" },
  { k: "My Profile", i: "ti-user-circle" },
  {
    k: "My Loans",
    i: "ti-wallet",
  },
  { k: "Financial Position", i: "ti-chart-bar" },
  { k: "Vehicle Marketplace", i: "ti-car-suv" },
  {
    k: "Loan Repayments",
    i: "ti-calendar-dollar",
  },
  { k: "Anika Optimiser", i: "ti-sparkles", badge: 3 },
  {
    k: "Messaging",
    i: "ti-messages",
    badge: 2,
  },
  { k: "My Hub", i: "ti-school" },
  { k: "My Documents", i: "ti-folder" },
  { k: "My Compliance", i: "ti-shield-check" },
  {
    k: "Settings",
    i: "ti-settings",
  },
];

export const BOTTOM_NAV: BottomNavItem[] = [
  { k: "Overview", i: "ti-layout-dashboard" },
  { k: "My Loans", i: "ti-wallet" },
  { k: "Messaging", i: "ti-messages", badge: 2 },
  { k: "Anika Optimiser", i: "ti-sparkles", badge: 3 },
  { k: "Menu", i: "ti-menu-2" },
];
