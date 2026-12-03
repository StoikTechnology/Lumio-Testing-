# Content style guide: Lumio Finance customer copy

This applies to everything a customer, director or joint applicant can read: screens, buttons, labels, errors, Anika's messages, emails and SMS, legal text, and any text the API sends to the browser. It doesn't apply to the staff console (internal) or to code.

`npm run content:lint` (in `apps/web`) fails the build if customer copy contains a dash or hyphen.

## Who we are

- **Brand:** always **Lumio Finance**. Use "we", "us" and "our" for Lumio Finance. Never name Unified Loans in customer copy.
- **Legal details** (licensee name, ABN, Australian Credit Licence number) come from configuration (`VITE_LICENSEE_NAME`, `VITE_LICENSEE_ABN`, `VITE_ACL_NUMBER`). Never type them into copy, and never invent them.
- **Anika** is our AI assistant. Introduce her as "Anika, our AI assistant" the first time on a page where it isn't obvious. She speaks in the first person ("I've checked…"), and is warm, brief and honest. Anika never promises approval or a rate. She estimates.

## Brand

- **Name:** always **Lumio Finance** in full in copy. "Lumio" alone is only the logo wordmark and the app icon label. Never "Lumio finance", "LumioFinance" or "LUMIO" in text.
- **Tagline:** "A brighter way to finance." (with the full stop). It sits under the logo in the sidebar and on the Dashboard. Don't rephrase it.
- **Brand line:** "Smarter lending for everyday Australians." Use it once where a short brand line fits (the first screen intro, the Create account brand panel). Don't add it to every screen.
- **Business details** (footer, contact links) come from `apps/web/src/constants/brand.ts`. Never type them into a screen:
  - 34 Freedom Drive, Kallangur QLD 4503, Australia
  - 07 3523 6347 (link `tel:+61735236347`)
  - contact@lumiofinance.com.au (link `mailto:`)
  - lumiofinance.com.au (link `https://lumiofinance.com.au`)
  - CRN 538734
- **Licensee details are separate.** The licensee name, ABN and Australian Credit Licence number still come from configuration (see Who we are), not from the brand details.
- Logo, colours and fonts: `docs/brand/README.md`.

## Voice

- **Plain English for a busy person on a phone.** Short sentences, one idea each. About 15 words on average, and none longer than 25.
- **Speak to the customer as "you".** Use contractions (you're, we'll, it's, don't).
- **Confident and kind, never salesy:** no "amazing", "unlock", "seamless", "journey", "simply", "just", "Oops".
- **Explain why we ask** for anything personal, in one short sentence.
- **Never blame the customer.** Write "We couldn't find that ABN", not "You entered an invalid ABN".
- **No filler:** cut "please note", "in order to", "at this time", "kindly".

## Words we use

| Use | Not |
|---|---|
| loan, lender, repayments | facility, financier, instalments (except in legal text) |
| interest rate, comparison rate | APR, headline rate |
| estimate, estimated | quote (unless a lender has quoted), indicative |
| your matches | results, offers (they aren't offers) |
| credit check | credit enquiry (except in the privacy declaration) |
| a check that doesn't affect your credit score | soft enquiry, soft pull |
| whether you can comfortably afford the repayments | serviceability, capacity |
| responsible lending laws | NCCP, NCCP Act (except in the legal disclosure) |
| payslip, payslips | pay slip, pay-slip |
| full time, part time, casual, contract, self employed | full-time, part-time, self-employed |
| partner | spouse, significant other |
| joint applicant | co-borrower, co-applicant |
| other directors | co-directors |
| verification code | OTP, one-time code |
| email (noun and verb) | e-mail |
| living expenses | outgoings |
| ABN, GST, ATO, BAS | (spell out on first use where space allows: "Business Activity Statement (BAS)") |
| for example | e.g. |
| a week, a month (prose); per week (labels) | /wk, pw, p/w |

## Punctuation

- **No dashes or hyphens of any kind** in customer copy: no em dash (—), en dash (–), minus used as a dash, or hyphenated words. Rewrite instead:
  - **Joining two ideas:** use a full stop, a comma, a colon or "and". ("We've checked your income. It matches your payslips.")
  - **Ranges:** use "to". ("$450 to $1,990", "1 to 7 years", "Monday to Friday")
  - **Compound words:** open them or reword them. ("full time", "self employed", "up to date" → "current", "pre-approval" → "approval in principle", "year-to-date" → "so far this financial year", "non-refundable" → "not refundable", "3-year" → "3 year" or "three years")
  - **Option separators in lists:** use " · " or "or", never " - ".
- **Exceptions:** company and product names spelled with a hyphen by their owners (for example Mercedes-Benz), and wording the law requires us to quote word for word. The lint's allow list is in `apps/web/scripts/content/extract.ts`.
- **Other punctuation:**
  - One exclamation mark per screen at most, and only for real good news.
  - No ellipsis except in loading states ("Checking…").
  - Use straight quotes in code and curly apostrophes (’) only where existing copy already does. Be consistent within a file.

## Capitalisation

- **Sentence case** for everything: headings, buttons, labels, tabs, menu items. ("Your living expenses", not "Your Living Expenses".)
- **Capitalise proper nouns only:** Lumio Finance, Anika, Australian Business Register, Australian Taxation Office, the Privacy Act 1988, lender and product names.

## Australian English

Use: licence (noun) / license (verb), organisation, authorise, recognise, finalise, centre, cheque, enrol, favour, labour, judgement, program (software), per cent (in prose; % in figures), postcode, mobile, driver licence.

## Numbers, money, dates

- **Numerals** for all numbers in the interface ("3 lenders", "2 payslips").
- **Money:** $25,000 · $102 a week · $1,489 · no cents unless under $10 or legally needed.
- **Rates:** 7.65% p.a. Always pair an interest rate with its comparison rate where the law requires.
- **Dates:** 12 October 2026 in prose; DD/MM/YYYY in inputs.
- **Example numbers:**
  - mobile: 0412 345 678
  - landline: (07) 3123 4567
  - ABN: 51 824 753 556

## Buttons and actions

- **Start with a verb and say what happens:** "Continue", "Upload payslips", "Send link", "Choose Firstmac", "See my matches".
- **Don't use "Submit"** except for the final application submit.

## Errors and empty states

- **Say what happened and what to do next, in one or two sentences.** ("We couldn't reach the Australian Business Register. Enter your business details below and we'll check them for you.")
- **Field errors are specific:** "Enter a mobile number starting with 04", not "Invalid input".

## Legal and regulatory wording

- **Keep the comparison-rate warning word for word.** It contains no dashes.
- **Estimates are never offers.** Every repayment or rate shown says it's an estimate. Never write "guaranteed", "pre-approved", "instant approval" or "no credit check".
- **Have compliance approve any change** to declarations, consent or disclosure text before release.
