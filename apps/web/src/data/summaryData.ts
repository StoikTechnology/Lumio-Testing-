/**
 * The Final summary's snapshot cards: which cards show, in what order, and which screen each edits.
 * Every figure in them comes from the API's customer view (SummaryScreen liveSnapCards); nothing
 * here is shown as a figure.
 */
export const SNAP_CARDS = [
  { id: 'loan',     icon: 'CreditCard', title: 'Product and loan',       screenId: 'product',  sub: '', fields: [] },
  { id: 'profile',  icon: 'User',       title: 'Your profile',           screenId: 'profile',  sub: '', fields: [] },
  { id: 'income',   icon: 'Briefcase',  title: 'Income',                 screenId: 'income',   sub: '', fields: [] },
  { id: 'assets',   icon: 'Scale',      title: 'Assets and liabilities', screenId: 'assets',   sub: '', fields: [] },
  { id: 'expenses', icon: 'Home',       title: 'Living expenses',        screenId: 'expenses', sub: '', fields: [] },
];
