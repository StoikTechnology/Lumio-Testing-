import Overview from "@/features/overview/OverviewPage";
import DocumentPage from "@/features/documents/DocumentPage";
import MarketplacePage from "@/features/marketplace/MarketplacePage";
import MyProfilePage from "@/features/profile/MyProfilePage";
import MyLoansPage from "@/features/loans/MyLoansPage";
import FinancialPositionPage from "@/features/financial-position/FinancialPositionPage";
import MyCompliancePage from "@/features/compliance/CompliancePage";
import LoanRepaymentsPage from "@/features/repayments/LoanRepaymentPage";
import AnikaOptimiserPage from "@/features/anika/AnikaOptimiserPage";
import NotificationsPage from "@/features/notifications/NotificationsPage";
import MessagingPage from "@/features/messaging/MessagingPage";
import MyHubPage from "@/features/myhub/MyHubPage";
import SettingsPage from "@/features/settings/SettingsPage";

export const PAGE_MAP = {
  Overview: Overview,
  "My Profile": MyProfilePage,
  "My Loans": MyLoansPage,
  "Financial Position": FinancialPositionPage,
  "My Compliance": MyCompliancePage,
  "Loan Repayments": LoanRepaymentsPage,
  "Anika Optimiser": AnikaOptimiserPage,
  Notifications: NotificationsPage,
  Messaging: MessagingPage,
  "My Hub": MyHubPage,
  "My Documents": DocumentPage,
  Settings: SettingsPage,
  "Vehicle Marketplace": MarketplacePage,
} as const;

export type PageKey = keyof typeof PAGE_MAP;
