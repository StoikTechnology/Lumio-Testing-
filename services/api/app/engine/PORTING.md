# The engines: Python only

These Python engines are the **only** assessment engines. The web app no longer carries a
TypeScript copy: every credit calculation the customer journey and the staff console show —
lender matrix, serviceability, income verification, pricing, approval estimate, business doc
path, comparison rate — comes from this package through the API (`POST /v1/estimate`,
`POST /v1/applications/{id}/estimate`, `POST /v1/staff/assess`, the journey save / submit
responses). Payslip extraction lives in the LLM service (`services/llm`).

The engines were ported from the v1.0.0 TypeScript engines with exact parity; the fixtures
recorded then (`contracts/fixtures`, see its README) are frozen golden data that
`tests/parity` replays on every run.

## Workflow

```bash
# run parity (from services/api)
.venv/bin/python -m pytest tests/parity -q                       # committed set
PARITY_ONLY=fuzz-c0042 .venv/bin/python -m pytest tests/parity -q   # one case

# an engine / policy change that is MEANT to move results: check, rewrite, review
.venv/bin/python scripts/regenerate_fixtures.py            # lists every case that would change
.venv/bin/python scripts/regenerate_fixtures.py --write    # rewrite them; review the diff in the PR
```

Shared constants (matrix categories, pricing-control limits, comparison benchmark, business
house thresholds, labels) live in `contracts/reference-data/assessment.json`, read by
`engine/reference.py` and by the web UI, so the two cannot drift.

Each stage test feeds the recorded output of the previous stage in as its input (see `tests/parity/test_engine_parity.py`), so a module can be verified on its own.

## Module map

The left column is where each module came from (the retired browser copy), kept so the JS-semantics rules below make sense.

| Retired TypeScript (`apps/web/src/...`) | Python (`services/api/app/...`) | Public names (snake_case) |
|---|---|---|
| engine/finance.js | engine/finance.py | `num`, `monthly_repayment`, `principal_from_payment`, `comparison_rate`, `round_dp`, `aud` |
| engine/dates.js | engine/dates.py | `as_date` (+ `js_date`, `ms`, `diff_ms`, `to_iso`, `get_month`) |
| engine/config/benchmarks.js | engine/benchmarks.py | `annual_tax`, `hem_monthly(is_couple, dependants, gross_annual)`, `PERIODS`, `TAX_YEAR`, `NON_TAXABLE_INCOME`, `COMPARISON_BENCHMARK` |
| data/*.js, constants/screens.js | engine/reference.py | `INCOME_TYPES`, `PURPOSES`, `product_by_id`, `is_asset_product`, `is_business_product`, `BUSINESS_PURPOSES`, `DECLARATIONS`, `SCREENS`, `flow_screens`, `screen_index` |
| engine/applicantProfile.js | engine/applicant_profile.py | `build_applicant_profile(state, now)`, `build_inputs_ledger(profile, income, assumptions=None, biz=None)`, `LIVING_LABEL`, `EMP_LABEL` |
| engine/incomeVerification.js | engine/income_verification.py | `verify_income(profile, now)`, `name_similarity` |
| engine/serviceability.js | engine/serviceability.py | `assess_serviceability(profile, income, lender, customer_rate, amount_override=None)`, `DEFAULT_TERM` |
| engine/business.js | engine/business.py | `build_business_profile`, `doc_path`, `low_doc_path`, `assess_business_serviceability(biz, loan, rate=None, principal=None)`, `business_house_rules`, `score_business`, `BUSINESS_HOUSE`, `DOC_PATHS`, `ASSET_LABEL`, `LIAB_LABEL` |
| engine/pricing/ratePolicy.js | engine/pricing/rate_policy.py | same constant names (`FACTORS`, `CREDIT`, `GRADES`, `OFFER`, `CONTROLS`, ...) |
| engine/pricing/ratePredictor.js | engine/pricing/rate_predictor.py | `score_applicant`, `pricing_key`, `calibration_for`, `predict_rate(lender, product, band, score, quote_log=None, proxy=False)`, `describe_grade` |
| engine/pricing/approvalEstimate.js | engine/pricing/approval_estimate.py | `estimate_approval`, `APPROVAL_ESTIMATE` |
| engine/lenderMetrix/engine.js | engine/lender_metrix/engine.py | `match(scenario)`, `LM` namespace (`version`, `as_of`, `SOURCES`, `POSTCODES`, `pmt`, `costs`, `excluded`, ...) |
| engine/lenderMetrix/defaults.js | engine/lender_metrix/defaults.py | `DEFAULTS` |
| engine/lenderMetrix/adapter.js | engine/lender_metrix/adapter.py | `to_scenario(...) -> {"scenario", "assumptions"}`, `evaluate_panel`, `panel_lenders`, `HOUSE`, `MATRIX_VERSION`, `CATEGORIES` |
| engine/assess.js | engine/assess.py | `run_assessment(state, now) -> dict`, `POLICY_VERSION` |
| integrations/aion/mapping.js | aion/mapping.py | `build_section`, `sections_for_screen`, `build_all_sections(state, assessment, now)`, `SECTION_BY_SCREEN`, `SECTION_LABEL`, `SECTION_KEYS`, `AION_SCHEMA_VERSION`, `to_e164` |
| integrations/aion/schema.js | aion/schema.py | `REQUIRED`, `PII_PATHS`, `validate_section`, `mask_pii` |
| validations/screenRequirements.js (the web keeps it for the missing-fields list) | validation/requirements.py | `missing_for(screen_id, state, assessment)`, `is_au_mobile`, `is_au_landline`, `landline_error` |

## Rules

1. **Same data shapes.** Inputs and outputs are plain `dict`/`list` with the **same camelCase keys** as the JavaScript. Return values are what the TypeScript returns, so the API can hand the result straight to the web app.
2. **Use `app/engine/js.py` wherever JS semantics matter.** `Math.round` becomes `js_round`, `toFixed` becomes `to_fixed`, and `${x}` becomes `js_str(x)` (5.0 must print as `5`). Use `truthy(x)` for `if (x)`, `||` and `!x`: `[]` and `{}` are truthy in JS and falsy in Python. Also use `nullish`, `get` (optional chaining), `js_keys`/`js_values`/`js_entries` (integer-like keys first), `js_sorted(items, cmp)`, `js_min`/`js_max` (empty gives ±Infinity), `unique` (`new Set`) and `includes`. `None` stands for both null and undefined. Where JS arithmetic touches `undefined` (giving NaN) or `null` (counting as 0), handle it explicitly.
3. **Dates.** Any date-like field can arrive as a `datetime`, a `'YYYY-MM-DD'` string or an ISO timestamp string, so always go through `as_date()`. `now` is a naive `datetime` (local time). Return dates as `datetime`; the comparator prints them like `Date.toISOString()`.
4. **Object identity.** Where JS compares objects with `===` or `includes()` (`r === best`, `consolidable.includes(l)`), compare with `is`. Mutate dicts in place where the JS mutates objects (e.g. `r.likelihood = ...`).
5. **Copy text exactly.** Strings shown to people (headlines, notes, explanations, ledger rows) must match character for character, including `−` (U+2212), `·`, `—`, `×` and `≤`.
6. **Missing vs null.** The comparator treats a missing key and `None` as equal, and NaN/Infinity as `None`, matching `JSON.stringify`.
7. **Behaviour changes are deliberate.** `# PARITY NOTE:` comments mark JavaScript quirks preserved on purpose. A fix that changes results ships with regenerated, reviewed fixtures (`scripts/regenerate_fixtures.py`).
8. Keep the existing structure (function names, order) so results stay comparable with the frozen fixtures.
