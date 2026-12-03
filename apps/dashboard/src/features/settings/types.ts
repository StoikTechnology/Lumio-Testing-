import { ReactNode } from "react";

export type ToggleKey = "email" | "sms" | "debit" | "marketing";

export interface SettingItem {
  i: string;
  ic: string;
  bg: string;
  t: string;
  v: string;
  danger?: boolean;
}

export interface NotificationItem extends SettingItem {
  k: ToggleKey;
  i: string;
  ic: string;
  bg: string;
  t: string;
  v: string;
}

export interface SRProps {
  item: SettingItem;
  right?: ReactNode;
  danger?: boolean;
}

export interface SectionCardProps {
  title: string;
  children: ReactNode;
  accent?: string;
}
