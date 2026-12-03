export type ProfileSection = "personal" | "contact" | "employment" | "income";

export interface Profile {
  firstName: string;
  lastName: string;
  dob: string;
  gender: string;
  residency: string;
  relationship: string;
  household: string;
  dependants: string;
  mobile: string;
  email: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  livingSituation: string;
  durationYears: string;
  durationMonths: string;
  employer: string;
  role: string;
  empType: string;
  empStart: string;
  industry: string;
  abn: string;
  baseSalary: string;
  rentalIncome: string;
  otherIncome: string;
}
