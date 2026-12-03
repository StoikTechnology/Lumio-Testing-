export const chapters = [
  { title: "Getting started", stages: ["loanuse", "eligibility"] },
  { title: "Finding the right loan", stages: ["product", "loandetails"] },
  { title: "Understanding your finances", stages: ["business", "financials", "businessal", "directors", "profile", "income", "assets", "liabilities", "expenses"] },
  { title: "Reviewing and verifying", stages: ["privacy", "digitalsecurity", "summary", "lenders", "signup", "documentsupload", "connectbanks", "verificationstatus"] },
  { title: "Your loan dashboard", stages: ["dashboard"] },
];

export function chapterFor(stage) {
  return chapters.find(chapter => chapter.stages.includes(stage)) ?? chapters[0];
}
