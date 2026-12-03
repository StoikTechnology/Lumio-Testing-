export type NotificationCategory = "offers" | "messages" | "documents" | "loan_updates";
export type NotificationPriority = "urgent" | "high" | "normal";

export interface NotificationItem {
  id: number;
  category: NotificationCategory;
  priority: NotificationPriority;
  actor: string;
  actorRole: string;
  c: string;
  i: string;
  t: string;
  b: string;
  full: string;
  ts: string;
  act: string | null;
  isNew: boolean;
  download: boolean;
  details: string[][];
}
