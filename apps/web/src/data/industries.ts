/** ANZSIC 2006 divisions — nature of business. */
export const ANZSIC_DIVISIONS = [
  { code: 'A', label: 'Agriculture, forestry and fishing' },
  { code: 'B', label: 'Mining' },
  { code: 'C', label: 'Manufacturing' },
  { code: 'D', label: 'Electricity, gas, water and waste services' },
  { code: 'E', label: 'Construction' },
  { code: 'F', label: 'Wholesale trade' },
  { code: 'G', label: 'Retail trade' },
  { code: 'H', label: 'Accommodation and food services' },
  { code: 'I', label: 'Transport, postal and warehousing' },
  { code: 'J', label: 'Information media and telecommunications' },
  { code: 'K', label: 'Financial and insurance services' },
  { code: 'L', label: 'Rental, hiring and real estate services' },
  { code: 'M', label: 'Professional, scientific and technical services' },
  { code: 'N', label: 'Administrative and support services' },
  { code: 'O', label: 'Public administration and safety' },
  { code: 'P', label: 'Education and training' },
  { code: 'Q', label: 'Health care and social assistance' },
  { code: 'R', label: 'Arts and recreation services' },
  { code: 'S', label: 'Other services' },
];

export const BUSINESS_STRUCTURES = [
  { id: 'sole', icon: 'User', title: 'Sole trader', desc: 'Individual with an ABN' },
  { id: 'company', icon: 'Building2', title: 'Company', desc: 'Pty Ltd with an ACN' },
  { id: 'trust', icon: 'Landmark', title: 'Trust', desc: 'Corporate or individual trustee' },
  { id: 'partnership', icon: 'Users', title: 'Partnership', desc: '2 or more partners' },
];

/** Band values are stored with the application (and compared in code), so they keep their original form. Show them with bandLabel(). */
export const EMPLOYEE_BANDS = ['Just me', '2–4', '5–19', '20–199', '200+'];
export const TURNOVER_BANDS = ['Under $75k', '$75k–$250k', '$250k–$1m', '$1m–$5m', '$5m–$10m', 'Over $10m'];

/** Display text for an employee or turnover band: "$75k–$250k" → "$75,000 to $250,000". */
export const bandLabel = (band: string): string => band
  .replace(/\s*–\s*/g, ' to ')
  .replace(/\$(\d+)k\b/g, '$$$1,000')
  .replace(/\$(\d+)m\b/g, '$$$1 million')
  .replace(/^(\d+)\+$/, '$1 or more');
