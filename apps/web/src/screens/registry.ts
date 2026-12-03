import { lazy } from 'react';



/** Screen id → lazy component. App and the director portal both render from this. */
export const SCREEN_REGISTRY = {
  loanuse:            lazy(() => import('./LoanUseScreen').then(m => ({ default: m.LoanUseScreen }))),
  eligibility:        lazy(() => import('./EligibilityScreen').then(m => ({ default: m.EligibilityScreen }))),
  product:            lazy(() => import('./ProductScreen').then(m => ({ default: m.ProductScreen }))),
  loandetails:        lazy(() => import('./LoanDetailsScreen').then(m => ({ default: m.LoanDetailsScreen }))),
  business:           lazy(() => import('./BusinessScreen').then(m => ({ default: m.BusinessScreen }))),
  directors:          lazy(() => import('./DirectorsScreen').then(m => ({ default: m.DirectorsScreen }))),
  financials:         lazy(() => import('./FinancialsScreen').then(m => ({ default: m.FinancialsScreen }))),
  businessal:         lazy(() => import('./BusinessALScreen').then(m => ({ default: m.BusinessALScreen }))),
  profile:            lazy(() => import('./ProfileScreen').then(m => ({ default: m.ProfileScreen }))),
  income:             lazy(() => import('./IncomeScreen').then(m => ({ default: m.IncomeScreen }))),
  assets:             lazy(() => import('./AssetsScreen').then(m => ({ default: m.AssetsScreen }))),
  liabilities:        lazy(() => import('./LiabilitiesScreen').then(m => ({ default: m.LiabilitiesScreen }))),
  expenses:           lazy(() => import('./ExpensesScreen').then(m => ({ default: m.ExpensesScreen }))),
  privacy:            lazy(() => import('./PrivacyScreen').then(m => ({ default: m.PrivacyScreen }))),
  summary:            lazy(() => import('./SummaryScreen').then(m => ({ default: m.SummaryScreen }))),
  lenders:            lazy(() => import('./LendersScreen').then(m => ({ default: m.LendersScreen }))),
  signup:             lazy(() => import('./CreateAccount').then(m => ({ default: m.CreateAccount }))),
  documentsupload:    lazy(() => import('./DocumentsUploadScreen').then(m => ({ default: m.DocumentsUploadScreen }))),
  connectbanks:       lazy(() => import('./ConnectBanksScreen').then(m => ({ default: m.ConnectBanksScreen }))),
  verificationstatus: lazy(() => import('./VerificationStatusScreen').then(m => ({ default: m.VerificationStatusScreen }))),
  dashboard:          lazy(() => import('./DashboardScreen').then(m => ({ default: m.DashboardScreen }))),
};

