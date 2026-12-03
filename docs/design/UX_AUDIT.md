# Lumio Finance: customer journey UX audit

12 October 2026. Scope: the customer build (`vite --mode customer`) driving the real API. It covers every screen of the four journeys at desktop (1440×900) and phone (390×844), and the director and joint applicant private portal (`src/portal`). The staff console is out of scope.

**Method:**
- `apps/web/tests/e2e/journey_api.py --capture DIR` completes and captures these flows:
  - **car:** personal car loan, through to the Dashboard.
  - **couple:** de facto, with the partner's income helping with living expenses.
  - **joint + joint-portal:** caravan loan with a joint applicant, who then completes their own portal.
  - **business + director-portal:** manual business details, an invited director, financials, assets and debts, the applicant director's own steps through to the Dashboard, and the other director's portal.
- 182 states (361 screenshots), each scanned with axe-core (wcag2a, wcag2aa, wcag21aa) at both widths and reviewed by eye.
- The CSS was searched for places that bypass the design tokens.

**Severity:** **P1** blocks launch · **P2** should fix · **P3** polish.

## 1. Design language to keep as the standard

**Colour:**
- **Page:** one light theme: Off White with the brand Background wash (`--bg0`) under frosted white glass surfaces (`--surface-card`, `--surface-input`, `--surface-inner`).
- **Brand (guide v1.0, docs/brand/README.md):** Lumio Purple `--accent #7C3AED` (solid primary buttons, selection, focus), hover `--deep #6D28D9`; Electric Blue, Violet and Magenta in gradients only. `--accentg` (blue → purple) for fills behind white text, `--accentg-h` (Primary gradient) for progress, `--title-grad` for the gradient half of titles.
- **Text:** Midnight `--text0 #0A0F2C`, `--text1 #334155`, `--text2 #556275`.
- **Status:** green, amber and red, each with `*bg` and `*border` tints. Pills use tints, never solid fills.
- **Borders:** Light Grey (`--border`) for structure and purple at 26% (`--border2`) for interactive outlines.

**Type:** Sora (`--font-display`) for titles, card titles and headline figures; Inter (`--font-body`) for everything else.
- **Titles:** 28px, weight 700, tracking −0.7px (24px on phone), written as plain text plus a gradient word ("Your **matches**").
- **Body text:** 14px.
- **Labels:** 11px, weight 600, uppercase.
- **Card titles:** 15px, weight 700, with a 30px icon badge.
- **Repayments:** use the Your matches figure style everywhere: superscript $, 30px number, then "a week*".

**Shape and spacing:**
- **Content padding:** 36px on desktop, 20px on tablet, 14 to 16px on phone.
- **Cards:** 24px padding (16px on phone), radius `--r22`, 16px gap between cards.
- **Inputs and buttons:** 46px high. Buttons use `--r12`, inputs `--r8`, chips 999px.
- **Shadows:** `--card-shadow`.

**Patterns to standardise on:**
- ScreenHeader: eyebrow pill, gradient title, icon rows.
- Card with CardTitle.
- ChoiceCard: a radio ring that becomes a check, with tint and an accent border when selected.
- Chip.
- Floating BtnRow: ghost Back, gradient Continue, and the "Before you continue" jump list.
- AnikaPanel and AnikaInsightCard.
- Anika Live: a rail at 1280px and wider, a sheet below that.
- The portal code gate (`.dp-gate-card`).
- The sidebar: grouped steps with check dots and a progress card.

## 2. Findings

### 2.1 Design system and shared components

**DS-1 · P1 · Overlays are see-through on phone.**
- **Problem:** The Anika sheet and the date picker use 58% white with no blur, so page content shows through them. The date picker always opens downward, under the Continue bar on phone.
- **Fix:** Add `--surface-sheet` (white at 96%) and `--scrim` (dark at 45%). Flip the date picker upward, or show it as a bottom sheet on phone. Hide the Anika button, FloatingScrollNav and BtnRow while an overlay is open.

**DS-2 · P1 · Overlays inside the animated screen are trapped.**
- **Problem:** `UploadSheet` (`DocumentsUploadScreen.tsx:80`) is fixed inside a transformed parent. On phone the screen dims but the sheet sits out of sight, so customers can't upload ID.
- **Fix:** Portal it to `document.body`. Add a shared `<Sheet>`/`<Modal>` (portal, scrim, focus trap, Escape, z-index) and use it everywhere.

**DS-3 · P1 · There is no z-index scale.**
- **Problem:** The Anika button sits at 110, FloatingScrollNav at 120, the sheet and sidebar at 200, and the date picker and bank modal at 9999 (`!important`). The Anika button covers form fields and the list of missing answers.
- **Fix:** Add tokens `--z-rail 40`, `--z-bar 50`, `--z-fab 60`, `--z-drawer 80`, `--z-overlay 90`, `--z-popover 100`, `--z-toast 110`, and use nothing else.

**DS-4 · P1 · Rates appear without comparison rates.**
- **Problem:** The Anika Live rail rows (`AnikaLive.tsx:48`) and the phone button ("from 9.36% p.a.", `:145`) show an interest rate on its own.
- **Fix:** Show "x% p.a. · comparison y% p.a.*" in each row. Change the button to "from $102 a week*".

**DS-5 · P1 · Demo notices and tools show in the customer build.**
- **Problem:** `.env.customer` doesn't turn off `VITE_PROTOTYPE_TOOLS`. Customers see sample catalogue and preview notices, a raw `VITE_DIRECTOR_LOOKUP_URL`, "Open their page (demo)", another director's verification code, "Try sample payslips" and "Preview only".
- **Fix:** Gate all of them on one `IS_DEMO` flag. Fail the production build when a live provider isn't configured.

**DS-6 · P1 · Legal placeholders reach customers.**
- **Problem:** "[Licensee name]" and "[ACL number]" come from `legalDisclosures.ts` when the environment values are missing.
- **Fix:** Fail the production build when the licensee details are empty.

**DS-7 · P1 · Answers that matter for responsible lending are pre-filled.**
- **Problem:** The initial state and several screens pre-select answers: residency, relationship, dependants, housing, Dealership, "Yes, I've found it", Company, Leased, director shareholding and guarantor, and every living expense (including childcare with no dependants). The summary then calls them "Complete".
- **Fix:** Start them unset and require a choice. Living expenses become a suggestion the customer confirms.

**DS-8 · P2 · There are twelve different primary buttons.**
- **Problem:** They vary in height (36 to 48px), radius and size, and some use text arrows.
- **Fix:** One `Button` component (variants primary, secondary, ghost, danger-ghost, link; sizes sm 36, md 46, lg 52; radius `--r12`).

**DS-9 · P2 · Fields don't show errors after a blocked Continue.**
- **Problem:** On phone, the bar plus the missing-answers list takes about 230 of 844px.
- **Fix:** Mark each listed field invalid with an inline message, then scroll to and focus the first one. On phone, collapse the list to "N answers needed · Show".

**DS-10 · P2 · Continue gating is inconsistent.**
- **Problem:** Eligibility and Connect your bank disable Continue without saying why. Directors lets an empty list through, then the API returns a 422 and "Couldn't save" stays on screen.
- **Fix:** Never disable Continue; always list what's missing. Align `screenRequirements.ts` with `requirements.py`. When a save fails, explain it and offer Try again.

**DS-11 · P2 · Some tokens are used but never defined.**
- **Problem:** `--cta`, `--r24` and `--r14` don't exist, so some progress fills don't render. AGENTS.md documents tokens that don't exist either.
- **Fix:** Define or replace them, and update AGENTS.md.

**DS-12 · P2 · Many values bypass the tokens.**
- **Problem:**
  - 84 hex colours outside `variables.css`.
  - About 811 literal pixel spacings.
  - 63 literal shadows.
  - 34 font sizes, some as small as 9px.
  - About 200 inline style objects.
  - `!important` hacks.
- **Fix:** Add a `--fs-*` type scale (11, 12, 13, 14, 16, 18, 24, 28, 32), map spacing to `--sp*`, and move inline styles into CSS.

**DS-13 · P2 · The range slider is hard to see and inaccessible.**
- **Problem:** The track is invisible, there's no slider role or keyboard support, and the side input has no label.
- **Fix:** Give the track `--border2`, use a proper range input (or the ARIA role plus arrow keys), and label the side input.

**DS-14 · P2 · Interactive controls are nested inside interactive cards.**
- **Problem:** On Eligibility, Product and the date trigger.
- **Fix:** Make each card a label around a real input, with secondary buttons outside it.

**DS-15 · P2 · Controls without accessible names.**
- **Problem:** Selects and inputs with no linked label.
- **Fix:** Link labels with `htmlFor`/`id` in `FormField`, and give stepper inputs an `aria-label`.

**DS-16 · P2 · Contrast is too low in places.**
- **Problem:** The red missing-answers text is about 3.4:1, and small `--text2` text on glass is pale.
- **Fix:** Add `--red-text #BE123C`, and use a darker colour for small text.

**DS-17 · P2 · The typewriter effect delays static text.**
- **Problem:** It runs at 14ms per character after an 800ms pause, so a message takes 2 to 5 seconds.
- **Fix:** Render static text instantly, and keep typing for real streamed output only. Respect reduced motion.

**DS-18 · P2 · The "?" avatar looks like a help button.**
- **Fix:** Hide it until the customer's initials exist, or use a person icon.

**DS-19 · P2 · Mobile numbers are entered two different ways.**
- **Problem:** Create account asks for the email and mobile again.
- **Fix:** One `PhoneInput` that accepts 04, +614 or 4 and normalises it. Pre-fill Create account from Profile.

**DS-20 · P2 · The phone navigation drawer is hard to close.**
- **Problem:** It has no close button, ignores Escape and doesn't trap focus.
- **Fix:** Add a close button, Escape and a focus trap, then return focus to the menu button.

**DS-21 · P2 · Lender logos are text abbreviations.**
- **Problem:** Two products from the same lender get different marks.
- **Fix:** Use real logos, with a monogram per lender as the fallback.

**DS-22 · P3 · Stat tiles use three unrelated tints.**
- **Problem:** "Owing $0" shows in red.
- **Fix:** One neutral tile, coloured only for meaningful values.

**DS-23 · P3 · Chip heights vary, and the ABN placeholder is cut off.**
- **Fix:** Use `min-height` on chips and shorten the placeholder.

**DS-24 · P3 · Fonts load from Google's CDN.**
- **Fix:** Self-host Inter and preload it.

**DS-25 · P3 · Money inputs are inconsistent.**
- **Problem:** They're unformatted, with no minus key on iOS.
- **Fix:** One `MoneyInput` that formats on blur, plus a Profit/Loss toggle.

### 2.2 Personal flow screens

**PF-1 · P1 · There's no Credit Guide or Privacy Policy document.**
- **Problem:** Customers agree to summaries only, and unticked boxes show no error state.
- **Fix:** Link the full documents and record the version the customer accepted.

**PF-2 · P2 · Match counts don't agree and the ranking isn't explained.**
- **Problem:** Lenders and loans are mixed up in the counts, and the top pick isn't the cheapest, with no reason given.
- **Fix:** Use one noun and one count from the API, and explain when the top pick isn't the cheapest.

**PF-3 · P2 · The no-match state contradicts itself.**
- **Problem:** Anika still talks about payslips, and Continue stays enabled.
- **Fix:** An empty state with the reasons and next actions, and no Continue.

**PF-4 · P2 · Product selection breaks the screen pattern.**
- **Problem:** It has an inline Continue with no Back, a marketing grid, and a "double click" tip on touch devices.
- **Fix:** Use BtnRow and remove the extras.

**PF-5 · P2 · Headers vary between screens.**
- **Problem:** Eligibility shows Anika above the header, Verification status has no header, Create account has two headings, and titles don't match the sidebar.
- **Fix:** Use ScreenHeader everywhere, with the title as "{plain} {gradient}" and no full stop.

**PF-6 · P2 · Loan details shows a sample rate next to the rail's rate.**
- **Problem:** "Amount to borrow" also looks disabled.
- **Fix:** A neutral empty state until a term is chosen, and style the amount as a result.

**PF-7 · P2 · Approval likelihood appears too early and in the wrong colours.**
- **Problem:** "Good chance" shows in amber.
- **Fix:** Hide likelihood until income is entered. Green for good, amber for possible, red only for unlikely.

**PF-8 · P2 · Profile fields are hard to use on phone.**
- **Problem:** Date of birth is a picker only and opens off-screen on phone, address lookup failures are silent, and field heights are uneven.
- **Fix:** Three numeric fields (DD/MM/YYYY), a visible address error that opens the manual form, and one field height.

**PF-9 · P2 · Assets and liabilities can't record "none".**
- **Problem:** The cards show both a radio ring and a chevron.
- **Fix:** Add explicit "I don't have any…" options, use checkbox rings only, and prompt for the property and mortgage when the customer owns a home.

**PF-10 · P2 · Income shows "Check complete" and "$0 a year" before anything is entered.**

**PF-11 · P2 · The final summary repeats its actions.**
- **Problem:** "See my matches" appears twice, and each row has an Edit pill, a status badge and a chevron.
- **Fix:** One primary action, with the whole row as the link.

**PF-12 · P3 · The Choose buttons on Your matches don't line up.**
- **Problem:** There are three ways to choose a lender, and long fee text wraps badly.

**PF-13 · P3 · The sidebar progress card overlaps the scrolled list.**

**PF-14 · P3 · Phone hides "Step N of M".**

**PF-15 · P3 · Copy needs rewording.**
- **Problem:** The Stoik co-brand isn't explained, the "Finance for the new generation" tagline is marketing, "Welcome back" shows on a first visit, and "Full doc" is jargon.

### 2.3 After matching

**AM-1 · P1 · Create account is a client-side mock.**
- **Problem:** Any 6 digits pass, and the Google and Outlook buttons do nothing.
- **Fix:** Use API send and verify endpoints with rate limits, and remove the social buttons.

**AM-2 · P1 · Documents other than payslips are marked uploaded without a file.**
- **Fix:** Upload the file to the API, with upload, checking and done states.

**AM-3 · P1 · Connect your bank has two sets of navigation and a simulated connection.**
- **Fix:** One screen driven by the global bar, a provider adapter, and a demo mode that is clearly labelled.

**AM-4 · P1 · The phone upload sheet is unreachable.** This has the same cause as DS-2.

**AM-5 · P2 · The payslip extraction panel is cramped.**
- **Fix:** Show it as a single-column key/value list below the document list.

**AM-6 · P2 · Status pills and counts.**
- **Problem:** The pills look like buttons, and the two screens count documents differently.
- **Fix:** Plain badges, one counting rule, and "You can add the rest from your dashboard".

**AM-7 · P2 · Verification status says "Verification complete" when nothing was verified.**

**AM-8 · P2 · The Dashboard is a wizard step with no actions.**
- **Problem:** Figures change silently from Your matches.
- **Fix:** Give it its own layout, link the outstanding documents, and explain any changed figures.

**AM-9 · P2 · "Disconnect" is green and has no confirmation.**

**AM-10 · P3 · Create account has nested tabs, two headings and a promise of messaging that doesn't exist.**

### 2.4 Business screens

**BZ-1 · P1 · Directors shows another director's code and an environment variable name.** Fixed by DS-5.

**BZ-2 · P2 · Business details asks for the structure twice and shows the ABN in two fields.**
- **Problem:** Address and industry are optional.
- **Fix:** One structure control, merge the lookup into the manual form, and require address and industry.

**BZ-3 · P2 · Director cards need work.**
- **Problem:** The shareholding label wraps, the email is truncated, the default is 0%, the total isn't checked against 100%, and the applicant's own card says "Not started".

**BZ-4 · P2 · Business assets and debts on phone.**
- **Problem:** Placeholders act as labels, the select is truncated, and the "off" toggle is invisible.

**BZ-5 · P3 · Financials.**
- **Problem:** Inputs are unformatted, losses can't be entered, and the tiles are uneven.

### 2.5 Portals

**PO-1 · P2 · The joint applicant's portal forces "De facto"** (`ApiPartyPortal.tsx:155`).
- **Problem:** The invite's contact details aren't pre-filled.

**PO-2 · P2 · Portal copy and navigation are written for the main applicant.**
- **Problem:** Back has nowhere to go on step 1, there's no save indicator, and the done state isn't a proper page.

**PO-3 · P2 · The code gate has no logo, no resend and no "Not you?" option.**

**PO-4 · P2 · Joint applicants and other directors are never asked for documents.**

## 3. Accessibility (axe-core)

84 of the 182 states have no violations.

| Rule | Impact | States | Nodes | Where |
|---|---|---|---|---|
| select-name | critical | 41 | 94 | Profile gender and state, director role, partner frequency |
| label | critical | 22 | 150 | Slider inputs, expense steppers, shareholding, joint relationship |
| nested-interactive | serious | 32 | 184 | Eligibility, Product, date fields |
| color-contrast | serious | 23 | 172 | Missing-answers list, locked nav labels |
| scrollable-region-focusable | serious | 16 | 16 | Connect your bank step pills |

Found by hand:
- Focus is shown only by a border-colour change.
- Dialogs have no focus trap or Escape.
- Some tap targets are under 44px: modal close, "Why we ask this", Summary Edit.
- The typewriter streams text into the page character by character.

## 4. Production readiness

- **Mocked:** create account, document uploads other than payslips, and the bank connection.
- **Visible demo text:** sample catalogue and preview notices, plus the demo tools that show another director's verification code.
- **Legal:** the licensee placeholders, the missing Credit Guide and Privacy Policy, rates shown without comparison rates, and pre-filled answers.
- **Errors:** a failed Directors save has no way to recover, and address lookup failures are silent.
- **Speed:** each Continue takes 0.6 to 0.8 seconds. The only slow part customers notice is the typewriter.
