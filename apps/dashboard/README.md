# Lumio Finance Member Dashboard

The dashboard uses React 19, Next.js App Router, and Tailwind CSS. Next.js is configured for a static export so the existing Lumio Site can continue to serve the built dashboard.

## Development

```sh
npm install
npm run dev
```

## Production build

```sh
npm run build
```

The static site is generated in `out/`.

## Icons and outside resources

The Tabler icon font is installed from npm (`@tabler/icons-webfont`, pinned to 3.50.0) and bundled into the build, so the static export loads no scripts or stylesheets from a CDN. It used to load `tabler-icons.min.css` from jsDelivr at `@latest`, which a strict Content Security Policy blocks (the icons then show as blanks) and which could change without notice. The only outside request left is Google Fonts (Sora and Inter); if those are blocked the system font is used.

## Responsive layout

- Phones below 768px use the compact mobile navigation and stacked content layouts.
- Tablets from 768px to 1023px use a compact navigation rail and tablet spacing.
- Larger screens use the full desktop layout.

The viewport meta tag supports device width and safe areas. Mobile layouts retain touch spacing and respect reduced motion preferences.

## v6 with the journey's member sign-up (24 November 2026)

This is v6 (Vehicle Marketplace on AutoPass, joint applications and partner reminders, revised offers; see `CHANGES.md`) with the member sign-up and journey data below carried over. Merge notes:

- v6 has no My Anika or Business Dashboard pages and no business profiles in My Profile, so the journey changes to those were dropped.
- My Loans: a signed-in member sees their own application from the journey (`MemberApplication`); the sample dashboard shows v6's `ApplicationInProgress` (joint application, reminders and revised offers).
- The application journey store keeps v6's sample application (`APP-2024-0847`) and switches to the member's application when they sign in.
- The Tabler icon font is bundled (`@tabler/icons-webfont` 3.50.0) instead of loaded from jsDelivr `@latest`, which strict CSPs block and which can change without notice.
- The Vehicle Marketplace still shows v6's example budget (borrowing power and weekly budget) for every member.

## Member sign-up and data from the application journey (19 November 2026)

The dashboard is served at `/dashboard/` inside the Lumio journey build (`npm run build`, then copy `out/` to the journey's `dist/dashboard/`). Asset paths are relative (`assetPrefix: "."` in `next.config.js`), so it also works under a sub-path.

### How a customer gets in

- **From the journey's "Create account" step.** Once the customer verifies their email and mobile there, the journey saves `lumio.member.signup.v1`. Opening `/dashboard/` within 24 hours creates their member account and signs them straight in, once.
- **Sign up on the dashboard.** If the journey saved an application on this device, the dashboard opens on "Create account" with their name, email and mobile filled in. After a one-time code, the account is created and the application is added.
- **Sign in.** Email or mobile, then a one-time code. Unknown emails and numbers get "No Lumio account uses this email". A returning customer's email is prefilled when the journey has their newer answers. Google and Microsoft are demo sign-ins.
- **Sessions** last 12 hours and survive reloads. Sign out ends the session.
- **`?preview=1`** or "Explore a sample dashboard" opens the sample member (Moses Okafor) without an account.

### Where each answer goes

| Journey answer | Dashboard section |
|---|---|
| Name, date of birth, residency, relationship, dependants, mobile, email, address, living situation, time at address | My Profile: Personal details, Contact and address; header, sidebar and greetings |
| Employment type, employer, role, time in job | My Profile: Employment |
| Income entries | My Profile: Income; Financial Position: income breakdown and take-home |
| Living expenses (and the household benchmark), rent | Financial Position: monthly cash flow |
| Assets | My Profile: Assets; Financial Position: assets and net worth |
| Liabilities (lender, balance, limit, repayment, paid out by this loan) | My Profile: Liabilities; Financial Position: liabilities and repayments |
| Product, amount, term, purpose, security, deposit, balloon, vehicle, dealer or private seller, joint applicant, digital currency security | My Loans: Your application; Overview: application card and milestones |
| Chosen lender (or the top match), estimated rate, comparison rate, repayments, fees | My Loans; Overview metrics |
| Credit check score | Overview: Equifax score (other scores show as pending) |
| Payslips and documents uploaded | My Documents |
| Business details (industry, ABN) | My Profile: Employment. v6 has no Business Dashboard or business profiles, so the other business answers (financials, business assets and debts, directors) are kept in the member record (`member.business`) but not shown. |
| Final summary review sections | My Loans: "Everything you told us" |

Pages with no member data yet (Loan Repayments, My Compliance, Messaging, Notifications, Anika Optimiser, My Hub) keep their example content, with a note saying so.

### Code

- `src/shared/member/memberData.ts`: reads the journey's handoff and builds a `MemberRecord`; `memberFinances` and `estimateTax` (2025–26 resident rates plus the Medicare levy) for the estimates.
- `src/shared/member/memberStore.ts`: accounts, sessions, journey sync and the journey sign-up handover.
- `src/shared/member/MemberContext.tsx`: `useMember`, `useMemberIdentity` and the example notices.
- `src/features/loans/MemberApplication.tsx`: the member's application on My Loans.
- `src/app/AppShell.tsx` and `src/auth/*`: sign-up, sign-in and session flow.

### Before production

These records are kept in the browser's localStorage only so the demo works without a server. In production:

- sign-up, one-time codes and sessions come from the Lumio API;
- the journey hands over a short-lived session token, not contact details;
- each page loads the member's record from the API;
- nothing personal is stored in the browser.

### Dependencies

- `npm audit fix` updated Next.js from 16.4.2 to 16.4.6 (advisories GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8) plus two build tools. `npm audit` now reports 0 vulnerabilities.
- The register screen no longer asks for a password, because sign-in is by one-time code.
