# Lumio API — the record behind the journey and the Aion workspace

Aion (Anika workplace) **is** the Lumio core API (`services/api`, FastAPI + Postgres). There is
no separate Aion platform and nothing is delivered anywhere: what the customer enters is saved
in Postgres as the record, and the Aion staff workspace (credit team) reads and works that same
record through the staff API.

```
Customer browser ──PUT /v1/applications/{id}/journey──▶  Lumio core API  ──▶  Postgres (system of record)
  (raw answers per screen, wire format)                  engines (decision of record) ·        ▲
                                                         mandatory fields · sections ·         │
Director / joint portal ──/v1/portal/*──────────────────▶ sealed at rest · audit trail          │
                                                                                                │
Aion workspace (staff) ──/v1/staff/*── queue · stage · assign · notes · timeline · jobs ───────┘
```

- **Contract:** [`openapi.json`](openapi.json), generated from the app —
  `cd services/api && .venv/bin/python scripts/export_openapi.py` (`--check` in CI).
- **Data model:** each journey screen completes one or more **sections** (table below), built by
  `services/api/app/aion/mapping.py` and validated by `app/aion/schema.py` (schema version
  `AION_SCHEMA_VERSION`). A section gets a new version only when its data changes; every save is
  in the audit trail. Journey responses report each section as `"status": "saved"`.
- **Personal data** is sealed with AES-256-GCM at rest (sections, journey state, party contacts,
  credit reports, extracted payslips, staff notes, job payloads) and masked in the audit trail.

## Section map — what is captured where

| Journey screen | Section | Main fields |
|---|---|---|
| Personal or business, Eligibility, Product | `application` | loanUse, creditType (consumer-regulated / commercial), product code & kind, eligibility confirmations, joint flag |
| Loan details | `loan` | amount requested, deposit, amount to finance, term, weekly frequency, balloon (business only), purpose, security: condition, dealer/private, equipment class, GST, **vehicle** (year, make, model, badge, series, VIN, rego, odometer, data source, **PPSR** result), trade-in |
| Business details | `business` | entity, trading name, structure, ABN/ACN, ABN status & age, GST & age, ANZSIC, employees, turnover band, premises, address |
| Directors & guarantors | `directors` | each party: ref, name, role, shareholding, guarantor, applicant flag, contact, **profile status only** (+ homeowner / residency / age flags) |
| Business financials | `businessFinancials` | FY, turnover, NPBT, depreciation, interest, add-backs, EBITDA, BAS lodged, ATO debt & plan |
| Business assets & debts | `businessAssetsLiabilities` | assets, liabilities (refinance flag), net position |
| Your profile | `applicant.personal` | name, DOB, mobile (E.164), email, residency/visa, relationship, dependants + ages, addresses (Google parts, months at address, residential status) |
| Your profile | `applicant.employment` | each employment: type, current, employer name, **employer landline**, occupation, months |
| Your profile | `household` | partner income support + partner details & income (not a borrower), expense share % and basis, **joint applicant** (name, contact, same-address confirmation, invite ref, profile status) |
| Income | `applicant.income` | sources (type, gross, frequency, annualised), declared total, **Anika payslip verification** (status, payslip/YTD annualised, assessed, variance) |
| Assets | `applicant.assets` | each asset: type, description, value, attached finance |
| Liabilities | `applicant.liabilities` | type, lender, balance, limit, repayment, rate, refinance flag |
| Living expenses | `applicant.expenses` | categories (monthly), household total, applicant share, rent, HEM benchmark |
| Privacy & consent | `consents` | each declaration + text + accepted, credit-check consent, disclosure version, timestamp |
| *(API, after consent)* | `creditFile` + credit report | bureau, enquiry type (soft quote by default), score & band, file age, enquiries, defaults, judgments, CCR summary, report ref. The customer only ever sees the band. |
| Final summary / Your matches | `assessment` | engine & rate-policy versions, risk grade, recommendation & conditions, serviceability (NSR/DSR or DSCR), doc path, **top 3 matches** (rate, comparison, weekly repayment, financed, brokerage, likelihood estimate), **selected lender** |
| Document uploads | `documents` + document records | payslips with Anika extraction, other uploaded documents by owner (primary / partner) |
| Connect banks | `bankStatements` | connected, provider, institutions, days, conduct summary |
| Your matches → Continue | submit | final versions of every section, selected lender, decision of record (`assessments`, kind `submit`). The application joins the credit queue at stage `new`. |
| Director / joint portal | party record | invite status, then that person's own `applicant.*` + `consents` sections (kept on the party, shown to staff only) |

## Customer lifecycle and credit queue

`status` is what the customer sees: `draft` → `submitted` (on submit) → `withdrawn`.

`stage` is the credit team's queue (staff API only, `null` for drafts):

```
new ──▶ in_review ──▶ approved ──▶ settled
            │  ▲   └──▶ declined
            ▼  │
         more_info
any non-final stage ──▶ withdrawn            final: declined · settled · withdrawn
```

Brokers can move applications to `in_review` / `more_info` (and withdraw them); `approved`,
`declined` and `settled` need the `manager` or `admin` role. A transition the workflow doesn't
allow is `409 invalid_transition`. Assignment, stage changes (with reason) and internal notes are
all written to the audit trail (`GET /v1/staff/applications/{id}/timeline`). Notes are internal
and never returned by customer or portal endpoints.

## Background jobs

Work that must not block a request runs from the `jobs` table, processed by
`python -m app.worker` (claimed with `FOR UPDATE SKIP LOCKED`; retries 1 s → 15 min, then `dead`):

| Job | When |
|---|---|
| `notify` | a director / joint applicant is invited — private link by email, one-time code by SMS |
| `extract_document` | the Anika LLM service was unavailable when a payslip was uploaded (document saved as `pending`) |

Staff see and re-queue jobs at `GET /v1/staff/jobs` and `POST /v1/staff/jobs/{id}/retry`.
