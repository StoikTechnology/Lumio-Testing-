# v6: Vehicle Marketplace connected to AutoPass

The showroom (Vehicle Marketplace) now runs on the AutoPass gateway. The look stays as it was:
same hero, filters, cards and detail view. Behind it, stock, requests, offers, messages and
deposits are real AutoPass operations through Lumio's server route (`/api/vehicle-marketplace/*`).

## What the member can do
| Feature | Where | AutoPass operation |
|---|---|---|
| Browse live stock with full details: VIN, rego, odometer, engine, location, map link, dealer documents (logbook, PPSR, damage, inspection, warranty) | Showroom → vehicle detail | GET /marketplace |
| Anika recommendations: ranked from live stock against an adjustable budget and priorities (family space, running costs, towing, close to Brisbane, nearly new), with reasons and watch-outs | Showroom → Anika's picks | Deterministic (`anikaRecommend.ts`), no LLM |
| Anika price check against comparable live stock | Vehicle detail | GET /anika/vehicle/{id} |
| Enquire, make an offer, or ask to buy at the advertised price, with a structured trade-in | Vehicle detail → Enquire / Buy and pay deposit | POST /requests |
| Book a test drive (day and time) | Vehicle detail; My deals | POST /requests + /deals/{id}/status |
| Build your vehicle (configurator) → factory order to the brand's dealer; falls back to Find me a vehicle if the brand has no dealer on AutoPass | Build My Vehicle | POST /requests (order_type factory + spec) |
| Find me a vehicle: describe it, Anika pre-selects dealers, sends to up to 3 | Find me a vehicle | POST /requests (order_type sourcing), one per dealer |
| Receive vehicle, trade-in, delivery and accessory offers; accept or decline each with a reason; the dealer can revise | My deals | /offers/{id}/accept, /offers/{id}/decline |
| Package total: vehicle + delivery + accessories − trade-in + trade-in loan payout − deposit | My deals | Deal summary |
| Talk to the dealership salesperson and the broker in one deal conversation; attach photos and documents | My deals → Conversation | /deals/{id}/messages, /documents |
| Buy the vehicle | My deals → Buy this vehicle | /deals/{id}/purchase |
| Pay a deposit by credit/debit card or BECS direct debit | My deals → Pay deposit | /deals/{id}/deposits + provider hosted fields + signed webhook |
| Send a vehicle to the broker so finance can be finalised: link broker with consent, set authority (negotiate, or negotiate and buy up to a limit), share finance approval, finance estimate | Vehicle detail; Anika's picks; My deals | /deals/{id}/link-broker, /broker-authority, /finance-scenario |

## Files
- `src/features/marketplace/autopass/`
  - `types.ts`: gateway types and the `AutopassApi` contract.
  - `client.ts`: live client for the BFF route.
  - `previewGateway.ts`: PREVIEW ONLY. An in-browser gateway with the same rules, seeded from the showroom stock, that simulates dealer and broker replies.
  - `useAutopass.ts`: shared store. `NEXT_PUBLIC_AUTOPASS_MODE=live` selects the live client.
  - `adapter.ts`: AutoPass listing → existing showroom `Vehicle`.
  - `anikaRecommend.ts`, `brokerProfile.ts`, `financeHandoff.ts`.
  - `ui/`:
    - `AnikaPicks`, `ListingPanel`
    - sheets: `RequestSheet`, `TestDriveSheet`, `BrokerSheet`, `DepositSheet` (+ `stripeElements.ts`)
    - sections: `FindVehicleSection`, `DealsSection`
    - shared: `TradeInFields`, `common`, `styles`
- Changed:
  - `MarketplacePage.tsx`: data from AutoPass; tabs Showroom / Build My Vehicle / Find me a vehicle / My deals.
  - `DetailModal.tsx`: listing panel; buttons rewired.
  - `BuildVehicleSection.tsx`: order goes to AutoPass.
  - `types.ts`: `photoUrl` and `autopass` on `Vehicle`.
  - `imageMap.ts`, `FeaturedVehicleCarousel.tsx`: AutoPass photos.
- Removed (demo-only, replaced by live flows): `ConnectedMarketplace.tsx`, `MemberOffersSection.tsx`, `DepositModal.tsx`, `TestDriveModal.tsx`, `VehicleApplyModal.tsx`.
- `worker/autopass/`: Cloudflare Worker for `/api/vehicle-marketplace/*`, wrapping AutoPass's `customer-bff.mjs`. Needs `nodejs_compat` and the secrets listed in the file.
- `package.json`: Next.js 16.4.2 → 16.4.6 (16.4.2 has a known security advisory). `npm audit --omit=dev` reports 0 vulnerabilities.

## Going live
1. Deploy the AutoPass gateway with the v6 extensions (Autopass_Backend package: docs/LUMIO_CUSTOMER_EXTENSIONS.md).
2. Build Lumio Identity (blueprint section 6) and implement `identify()` in `worker/autopass/index.js`. Until then the route returns 401 by design: the demo sign-in is not identity.
3. Provision each member in AutoPass as `lumio:<subject>` with their verified email. The bridge refuses unknown customers.
4. Create the Lumio brokerage org in AutoPass and set `NEXT_PUBLIC_AUTOPASS_BROKER_ORG`.
5. Stripe:
   - set up the merchant / Connect model with dealers
   - set `PAYMENTS_MODE=live` and the Stripe keys on the gateway
   - point the Stripe webhook to /v1/integrations/payments/events
   - add `js.stripe.com` to the dashboard CSP (script-src, frame-src)
6. Build with `NEXT_PUBLIC_AUTOPASS_MODE=live`, retire `worker/index.js` (the old chatgpt.site proxy), and run the role tests in staging.

## Preview-only behaviour
In the preview, dealers and Sarah reply automatically within seconds, test drives complete themselves, and deposits use sandbox test instruments with no real money. None of this runs in live mode.

---

# Changes: joint application and partner reminders

Location: My Loans > Application in progress. Replaces the old `ApplicationInProgress` in `MyLoansPage.tsx`.

## New files (`src/features/loans/application/`)
- `applicationData.ts`: consistent example data. 2024 Hyundai Tucson Highlander from marketplace stock ($54,990), $7,000 deposit, $495 + $3.40 fees financed, $48,488.40 at 7.29% fixed over 60 months. The repayment is calculated with `calcPMT`, not typed. Joint application: Moses (submitted) and Amara (2 of 7 steps).
- `jointApplication.ts`: pure rules usable on the server too.
  - Application stays at "Both applicants submit" until every applicant has submitted.
  - Partner reminders: one per 24 h, max 3 per 7 days, blocked once the partner submits or if they opt out. SMS and email between 8 pm and 8 am in the partner's time zone are scheduled for 8 am.
  - The reminder message lists step names only, with no figures from either applicant.
- ~~`purchaseDetails.ts`~~ (removed in v5): dealer tax invoice or private seller. ABN checksum (ATO method), VIN format (17 chars, no I/O/Q), AU mobile, file type and size (PDF/JPG/PNG/HEIC, 10 MB max), price-mismatch warnings, and a payout letter required when the seller has finance owing.
- `ApplicationInProgress.tsx`: UI for the vehicle (photo and specs), loan summary, joint applicants and reminder dialog. (The purchase details form was removed in v5.)

## Preview-only behaviour to replace with API calls
| Preview | Production |
| --- | --- |
| Reminder log in localStorage | `POST /applications/:id/applicants/:applicantId/reminders`, which re-checks the rules and goes through the Notification Orchestrator |
| Partner progress from static data | `GET /applications/:id/applicants`, filtered server-side to what the co-applicant consented to share |

---

# Changes: revised offers from a broker or analyst (customer view)

A broker or analyst may find a better lender, or a better structure, than the one the member picked from Anika's recommendations. For example, they might restructure a secured car loan into an unsecured loan that also pays off a credit card. They send it as an offer. This dashboard is customer-only: it shows the offer, Anika explains it, and the member decides. Creating offers happens in the staff Analyst Console, which is not part of this dashboard.

## What the member sees (My Loans > Application in progress)
- **Offer banner:** who sent it, the headline, the monthly and total cost change, lender and structure chips, Anika's two-sentence summary, and three buttons: **Accept offer**, **Learn more**, **Keep current application**.
- **Learn more** opens three tabs.
  - **Anika explains:**
    - why the analyst chose this structure
    - the member's profile
    - how they fit the lender's policy (Strong fit / Fits / Watch)
    - pros, cons and when keeping the current application may be better
    - "Ask Anika" questions with calculated answers (e.g. "What if I keep paying what I pay now?" → cleared in about 48 months, $1,414 less than the current setup)
  - **Side by side:** a full comparison and the analyst's personal note.
  - **Fine print:** repayments, total interest and fees, conditions, what happens next and the deadline.
- **Accept:** required confirmations. Extra ones appear for paying off and closing the card, for an unsecured loan, and for a higher total cost. Joint applications need every applicant to accept; until then the member can go back to the original. The loan summary switches to the accepted deal straight away with a "Revised" badge.
- **Keep current:** optional reason; the application continues unchanged.
- **Offer history:** every event, with timestamps (the audit trail).

## Files (`src/features/loans/application/`)
- `loanStructure.ts`: deal model, panel products (illustrative rates), member debts, like-for-like comparison.
- `proposals.ts`: offer lifecycle (`sent` → `viewed` → `accepted_by_you` → `accepted`, or `declined`, `reverted`, `withdrawn`, `expired`), the analyst's reasoning (`reasons`, `profile`, `lenderFit`), the member's actions and the example offer. `validateDraft` and `sendProposal` are the shared rules the Analyst Console and API must enforce: one open offer, an explanation, cheaper monthly or in total, and listed trade-offs plus a best-interests confirmation when it costs more or runs longer.
- `anikaExplainer.ts`: turns the calculated figures into Anika's summary, pros, cons, "keep current if" points and question answers. No figure appears that the engine didn't calculate. In production, this structured output is what the LLM is allowed to phrase.
- `ProposalViews.tsx`: banner, Learn more dialog, accept and decline dialogs, comparison table, history and the `LoanSummary` driven by the accepted deal.

## Production wiring
| Preview | Production |
| --- | --- |
| Example offer created in the browser | Analyst Console → `POST /applications/:id/proposals`, pushed to the member over the real-time channel plus a notification |
| Offer state in localStorage | `GET /applications/:id/proposals`; `POST .../proposals/:pid/{view,accept,decline,revert}` |
| "Restore the example offer" link in history | Remove |
| Lender-fit table typed into the example | Produced by the Product & Panel fit check and stored with the proposal |
| Accept updates the summary | Also generates a revised credit proposal disclosure for e-signature, records new consents (credit enquiry), withdraws the previous lender submission and moves the journey stage |
| Anika text from templates | LLM phrasing of `explainProposal()` output, logged with model and prompt versions |
