# Assessment engines: how Lumio assesses a borrower

The engines run **only in Python**, inside the core API (`services/api/app/engine/`). The browser never computes a rate, a ranking or an approval estimate. It sends the journey state to the API and shows the answer. Customers can't alter their own credit decision, and there is one copy of the policy to keep current.

```
Journey state (what the customer typed)  ──▶  API: harden (server-held facts win)  ──▶  engines  ──▶  view
                                               verified payslips, credit file,                    customer view  (/v1/estimate, journey save)
                                               staff-verified bank data, pricing controls         staff view     (/v1/staff/assess, console)

1. Applicant profile        app/engine/applicant_profile.py
   normalise loan, applicant, employment, income, liabilities, expenses
        │
2. Income verification      app/engine/income_verification.py
   declared income ⇄ Anika payslip extraction (LLM service: Claude + rules cross-check)
   → verified / variance / mismatch, assessed on the LOWER figure
        │
3. Lender Metrix            app/engine/lender_metrix/engine.py   (port of the vendored matrix, unchanged logic)
   real lender policy: Firstmac, Wisr, NOW Finance, Pepper Money, Branded, Alex Bank, Liberty, Latitude
   178 checks cited to document & page, published rate bands, fees, lifetime cost, weighted ranking
   adapter.py maps journey → scenario (unknowns stay unknown; assumptions flagged)
        │   └── 3a. House checks   adapter.py HOUSE + serviceability.py
        │        payslip variance; surplus / NSR / DSR at the UPPER indicative rate on the financed amount
        │
3b. Rate predictor          app/engine/pricing/rate_predictor.py + rate_policy.py
   9-factor risk scorecard (0–100) → grade A–E → ONE rate per lender inside its published band
   + calibration offset learned from recorded actual quotes (Postgres quote_log)
        │
3c. Business                app/engine/business.py — DSCR, leverage, doc path (low / lite / full)
        │
4. Recommendation           app/engine/assess.py — run_assessment(state, now)
   ranking: fit 25 · approval likelihood 20 · cost 20 · rate 15 · fees 10 · docs 10 (unlikely never leads)
   → rationale, conditions, quote-required lenders, what-if fixes, decision log
```

`run_assessment(state, now)` is the single entry point. `app/services/journey.py` calls it after **hardening** the state: the server replaces anything the customer could inflate with what it holds (verified payslips, the credit file pulled after consent, bank data verified by staff, the manager's pricing controls). `app/services/customer_view.py` then builds the customer's view from explicit allow-lists: lender, single estimated rate, comparison rate, weekly repayment, fees and brokerage, a likelihood **label** ("Strong chance" … "Less likely", no percentage), a fit label, documents needed and a plain-English Anika note. It never carries rules, thresholds, risk grade, rate drivers, pricing flex, decision log, credit score or other parties' answers. `tests/customer_safety.py` scans all 140 journey fixtures through both estimate endpoints for leaks.

Results are cached in Redis (sealed), keyed on the hardened state, engine and policy versions and pricing controls. Live estimates have a 120 s TTL (`ESTIMATE_CACHE_TTL_S`) and recorded assessments 900 s (`ASSESSMENT_CACHE_TTL_S`). Assessments run on screen saves, at submit and by staff are stored in Postgres (`assessments`: encrypted result, input hash, policy and rate-policy versions, duration). The `submit` record is the decision of record.

A full assessment takes about 4 ms.

## Where the results appear

| Where | Source |
|---|---|
| Anika Live (right rail from Loan details to Final summary) | `POST /v1/estimate`, or `/v1/applications/{id}/estimate` once an application exists. Debounced 300 ms, last result kept on screen while updating, an "offline" badge if the API is unreachable |
| Your matches (top 3, weekly repayments) | Same customer view; the selection is checked again on the server at submit |
| Repayment estimate and comparison rate (legal disclosure) | `repayment` block of the customer view (comparison rate computed in Python) |
| Final summary (serviceability, surplus, income) | Customer view `serviceability` / `income` / `counts` |
| Assessment console (staff build) | `POST /v1/staff/assess`: full assessment with what-ifs (credit score, bank conduct, demo payslips) for one run only, never saved |
| Aion staff workspace | `GET /v1/staff/applications/{id}`: stored sections, decision records, credit reports, timeline |

## Rate predictor (single rate per lender)

Pricing rules live in `app/engine/pricing/rate_policy.py` (version `UL-PRICING-2026.10`); the full policy is in the **Unified Rate Offer Rules** doc. In short:

- Scorecard: credit 30 · capacity 15 · debt 10 · employment 10 · evidence 8 · stability 7 · security 10 · conduct 5 · structure 5.
- `rate = floor + (ceiling − floor) × clamp((P − 8) / 62) + lender offset`, clamped to the band and rounded to 0.01%. Score-banded lenders (Wisr, Alex Bank) exclude the credit factor.
- Serviceability is tested at the predicted rate + 2.00%; a +3.00% stress is shown; anything over 20% p.a. is flagged for responsible-lending review; grade E is referred.
- Brokers record actual quotes in the console's Pricing tab (`POST /v1/staff/quotes`, stored in `quote_log`). After 3 quotes for a lender product, the mean error becomes an offset and the confidence shown becomes the measured error.

## Manager pricing controls

Set in Console → Pricing (`PUT /v1/staff/pricing-controls`, **manager role required**, audited). They apply to every lender, with limits from `contracts/reference-data/assessment.json`:

- **Brokerage** $450–$1,990 (default $990). It is financed into the loan, included in the repayment and comparison rate, and shown on every rate card. A lender whose only failed rule is its brokerage cap is re-screened at that cap (e.g. Firstmac $1,210) instead of being declined.
- **Rate flex** 0–2.00% off the predicted rate. It never increases a rate (ASIC flex-commission ban), never goes below the lender's floor, never applies to grade E, and needs lender approval.

## Commercial (business) path

Chosen on the first screen (**For business use**).
- **Business products:**
  - business vehicle (matrix `commercial`: Pepper, Liberty, Branded);
  - equipment (matrix `equipment`: Pepper, primary/secondary/tertiary class);
  - unsecured business loan: no matrix policy, so it is **quote-based** and sized on cash flow.
- **Consumer asset products:** car, caravan, motorcycle (`motorbike`), motorhome. Motorhomes are screened under the caravan/RV policy, flagged as an assumption.

`app/engine/business.py`:
- `build_business_profile`: entity, ABN/GST age, EBITDA (NPBT + depreciation + interest + add-backs), business assets and liabilities, directors (**status only**).
- **Serviceability:**
  - DSCR = EBITDA ÷ (existing business debt service + new repayment at the predicted rate + 2%).
  - The house minimum is **1.25×**, with the maximum loan set at 1.25× and leverage ≤ 1.0× turnover.
- **Doc path:**
  - **Low doc:** established ABN and GST, within the low-doc limit (higher with a property-backed guarantor), strong guarantor credit, asset finance.
  - **Lite doc:** shorter history or larger amounts; assessed on bank statements / BAS.
  - **Full doc:** everything else, including ATO debt without a plan or BAS behind.
- **House rules:** DSCR, leverage, ABN active, time trading, ATO debt, BAS lodgement, guarantor present, director profiles complete.

**Directors and joint applicants** (`app/services/parties.py`, `/v1/portal/*`):
- Each gets a 128-bit link token plus a 6-digit SMS code: 5 attempts, 7-day expiry, and a resend revokes the old link. Both are stored hashed.
- Their answers are stored encrypted on their own party record. The applicant sees status only.

## Approval likelihood

`app/engine/pricing/approval_estimate.py` is **rules-based and uncalibrated**: it combines policy fit, risk grade, data completeness and outstanding items, capped by the decision. To make it a true probability, record each submitted application's lender outcome (the workflow stage history already captures approved / declined) and fit a model per lender.

## Lender policy source

The lender matrix is **Lender Metrix v2.3.0** (sources as of 30 Sep 2026). `app/engine/lender_metrix/engine.py` is a line-for-line port of the vendored `Lender-Metrix-Consumer.html` script. It is a deterministic screen of supplied lender documents, not lender credit approval. Every shortlisted option still needs lender assessment and a current quote, and the matrix's unresolved items stay visible as "Lender to confirm" in the console.

| Decision | Meaning |
|---|---|
| **In policy** | No documented hard rule fails, house checks pass, published pricing exists |
| **Quote** | No hard rule fails, but no published price for this scenario |
| **Outside** | A cited lender hard rule or a house check fails |
| **Awaiting** | Income not entered yet |

**Still to connect or confirm:**
- **Fields the journey doesn't capture yet** (licence type, bankruptcy/adverse declarations, Illion / Experian scores): sent as `unknown` or as a flagged assumption.
- **House serviceability thresholds:** `HOUSE` in `app/engine/lender_metrix/adapter.py`.
- **HEM:** `app/engine/benchmarks.py` is illustrative; swap in the licensed table.

## Changing policy safely

1. Change the Python (`app/engine/**`), or the shared limits in `contracts/reference-data/*.json`. The web reads the same JSON, so labels and limits can't drift.
2. Run `make test-api`. The parity suite compares every engine against `contracts/fixtures/` (140 journeys + 200 matrix scenarios, frozen v1.0.0 outputs).
3. If a change is **intended** to alter outputs:
   - run `services/api/.venv/bin/python services/api/scripts/regenerate_fixtures.py` to see exactly which cases and fields would change;
   - re-run with `--write`;
   - commit the fixture diff with the policy change, so reviewers see the effect.

**To re-vendor a new Lender Metrix release:** port the changed rules into `lender_metrix/engine.py`. If new check IDs appear, map their suffix in `CONCEPT` (adapter.py); unmapped IDs land under "Pricing, TMD & quote". Then regenerate and review the fixtures as above.

## Anika payslip extraction

Uploads go to the API (`POST /v1/applications/{id}/documents`, kind `payslip`). The file is stored encrypted, then the API calls the **LLM service**:
- **Extraction:** Claude reads the PDF or image and returns schema-constrained fields (structured outputs). The deterministic rules parser reads the same document, and the two are cross-checked: agreement raises confidence, while disagreement is flagged for review.
- **Fallback:** if Claude is unavailable, times out or refuses, the rules result is used with `llmStatus: fallback`, and nothing is guessed. If the LLM service itself is down, the API queues an `extract_document` job and the journey shows "queued".
- **Verification:** `income_verification.py` uses only payslips the server extracted. The browser's copy is never trusted.

Models and settings: `services/llm/README.md`.

## Repayment estimates and legal disclosure

Every repayment shown uses Anika's predicted rate for the top lender (or an illustrative rate until there's enough information). The figures, including the comparison rate on the $30,000 / 5-year example, come from the API. The disclosure wording lives in `apps/web/src/data/legalDisclosures.ts`:
- estimate, not an offer;
- assumptions and fees;
- the prescribed comparison-rate warning, verbatim;
- NCCP responsible lending;
- fees and commissions;
- TMD;
- credit checks and privacy;
- business-purpose credit;
- hardship and AFCA;
- licensee and ACL.

Set `VITE_LICENSEE_NAME`, `VITE_ACL_NUMBER`, `VITE_LICENSEE_ABN`, `VITE_CREDIT_GUIDE_URL` and `VITE_PRIVACY_URL`. **Have your compliance adviser approve the wording before go-live.**

## Application rules (Continue gating)

`apps/web/src/validations/screenRequirements.ts` lists missing items instantly (tap one to jump to the field). `services/api/app/validation/requirements.py` enforces the same rules on the server when a screen is saved, so the server is the authority. When you change a rule, change both files: the Python side is checked against the fixtures, the browser side by `apps/web/tests/web.test.ts`.
- **Loan details:** a loan term.
- **Business details:** an ABN lookup (entity, ABN, structure).
- **Profile:**
  - name, date of birth, mobile, email and address;
  - employment type, employer and employer **landline** (mobiles are rejected);
  - partner details when a partner's income supports living costs;
  - joint applicant details plus a sent link for joint asset loans.
- **Income:** a type, amount and frequency for each source.
- **Liabilities:** lender, balance and repayment (cards: lender, limit and balance).
- **Your matches:** one of the top 3.
- **Privacy:** every declaration ticked.
