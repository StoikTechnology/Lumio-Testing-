# Customer copy: sign-off notes

All customer copy has been edited to `docs/CONTENT_STYLE.md`: plain Australian English, the Lumio Finance brand, and no dashes or hyphens. Three checks keep it that way:
- `npm run content:lint` (web: about 2,170 strings);
- `tests/unit/test_customer_copy_style.py` and `tests/customer_safety.py` (API: Continue labels, error messages, the customer view on every fixture);
- `services/llm/tests/test_voice.py` (Anika's templates and payslip messages).

Two items need sign-off before go-live.

## 1. Legal wording changed (compliance to approve)

The prescribed comparison rate warning is unchanged, word for word. Other legal text was edited for readability, with the intent of keeping its meaning. The full history is `git log -p -- apps/web/src/data/legalDisclosures.ts contracts/reference-data/privacy.json`. The latest changes are:

| Where | Before | After |
|---|---|---|
| `legalDisclosures.ts`, "This is an estimate" | "…fees we don't know yet. For example, unpublished lender…" (fragment) | "…Examples are unpublished lender…" (list unchanged) |
| `legalDisclosures.ts`, Anika's consumer explanation, and the `AnikaLive.tsx` disclaimer | "The comparison rate shows the cost including known fees." | "The comparison rate combines the interest rate and known fees into one yearly rate, so you can compare loans more easily." |
| same | "You'll get it after you complete your application and documents and the lender assesses it." | "You'll get the contract once you've completed your application and the lender has assessed it." |
| `legalDisclosures.ts`, Anika's business explanation | "The lender gives you your actual rate… after you complete your application and documents and they assess it" | "The lender will confirm your actual rate and repayments once you've completed your application and they've assessed it." |
| Eligibility, "Why we ask this" | "under the National Consumer Credit Protection Act" | "under consumer credit laws" |
| `privacy.json`, section 1 | "we make a credit check that doesn't affect your credit score" | "we do a credit check that doesn't affect your credit score" |
| `privacy.json`, declaration 2 | "to make a soft credit enquiry, which doesn't affect my credit score," | "to make a credit enquiry that doesn't affect my credit score," |

**Also for compliance:**
- Anika's comparison rate note (`services/llm/app/anika/explain.py`) is a shortened form of the warning, shown next to the full text in the disclaimer. Confirm that this is acceptable.
- The privacy section titled "Credit Guide and quote" never mentions a quote.
- "You can ask us to delete it at any time" may overstate deletion rights, given record keeping obligations.
- Licensee details must be configured (`VITE_LICENSEE_NAME`, `VITE_ACL_NUMBER`, `VITE_LICENSEE_ABN`, `VITE_CREDIT_GUIDE_URL`, `VITE_PRIVACY_URL`). Until they are, customers see "[Licensee name]" placeholders.

## 2. Claims to confirm (business)

Each of these is shown to customers as fact. Keep the claim only if it's true; otherwise change the copy.

- **Credit score:**
  - "Matching doesn't affect your credit score".
  - "A full credit check only happens after you choose a lender".
  - "Checking doesn't affect your credit score".

  These need to match the bureau enquiry type you actually use at matching.
- **Service:**
  - "All online, with no pressure calls".
  - "About 10 minutes" (application and director portal).
  - "Your matches will be ready in seconds".
- **Marketplace:** the Lumio Finance vehicle marketplace and "negotiate like a cash buyer", if the marketplace isn't live at launch.
- **Privacy:** "Only our credit team and the lender see their ID".
- **Lender rules stated as fact:** the $25,000 minimum income, security required over $70,000, and a 30% balloon limiting the term to 60 months.
- **Product features:** "Fast funding" and "Quick assessment" imply a promise about timing.
- **Business comparison rates:** business match cards show a comparison rate, while Anika says business lenders don't have to show one. Decide whether to show it.
- **Sign in:** "Continue with Outlook" (usually called Microsoft). Also decide whether the tagline "Finance for the new generation" stays.
- **Invite email and SMS:** no customer text exists yet (`services/api/app/services/notify.py`). Draft for approval:
  - **Email subject:** "Your secure link for a Lumio Finance loan application"
  - **Email body:** "Hi {name}, you've been named as a {director / joint applicant} on a loan application with Lumio Finance. Open your secure link to add your details: {link}. We'll text you a 6 digit verification code to open it. The link expires in {n} days. If you weren't expecting this, you can ignore this email."
  - **SMS:** "Lumio Finance: your verification code is {code}. Use it with the secure link we emailed you. Don't share this code with anyone."
