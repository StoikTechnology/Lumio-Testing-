# Repository Guidelines

Monorepo for Lumio (Unified Loans): `apps/web` (TypeScript + React), `services/api` (FastAPI core: system of record and Aion staff workspace), `services/llm` (Anika on Claude), `contracts/` (OpenAPI, shared reference data, frozen engine fixtures). Read `README.md`, then `docs/ARCHITECTURE.md`.

## Ground rules

- **Credit logic lives only in Python** (`services/api/app/engine/`). The web never computes rates, rankings, likelihoods, serviceability or comparison rates. It renders what the API returns (`useAssessment`, `/v1/estimate`, `/v1/staff/assess`).
- **The customer view never includes internal policy detail.** Anything new added to `app/services/customer_view.py` must be safe for the customer to see.
- **Personal data is sealed before it reaches Postgres** (`seal`/`open_sealed`) and never logged. The LLM service never logs documents, prompts or extracted fields.
- **Shared constants go in `contracts/reference-data/*.json`**, never duplicated between Python and TypeScript.
- **After changing an API response:** `make openapi` and commit `contracts/api/openapi.json` + `apps/web/src/integrations/lumio/api.gen.ts`.
- **Intended engine output changes:** `make fixtures`, review, `make fixtures WRITE=1`, and commit the fixture diff with the change.
- **Run `make check` before every PR** (CI runs the same).

## Commands

```bash
make setup | deps | migrate          # install, Postgres + Redis, migrations
make api | worker | llm | web | staff   # run services (one terminal each)
make test | lint | check             # tests, linters, everything CI runs
make openapi | fixtures              # regenerate contract / inspect engine fixture drift
```

## Web (`apps/web`)

React 19 + Vite, **strict TypeScript**, plain CSS (co-located `.css` files using the design tokens below; no Tailwind or CSS-in-JS), named exports, context consumed through `useApp()` only. Typing rules: no `any`, no `@ts-ignore`/`@ts-expect-error`; use `unknown` and narrow. There is no client-side router: navigation is index-based through `AppContext` (`next()`, `prev()`, `goTo(i)` from `useApp()`; never set `currentScreen` directly).

| Path | Purpose |
|---|---|
| `src/screens/` | One file (+ optional `.css`) per step; `registry.ts` maps screen id → lazy component |
| `src/constants/screens.ts` | Ordered screens with `flows` tags (consumer / business / director), from `contracts/reference-data/screens.json` |
| `src/context/AppContext.tsx` | Journey state, navigation, Continue gating, live assessment (via `useAssessment`) |
| `src/types/` | `journey.ts` (`JourneyState`), `assessment.ts` (API assessment shapes), `app.ts` |
| `src/integrations/lumio/` | API client (`client.ts`), staff client (`staff.ts`), generated types (`api.gen.ts`, never edit by hand) |
| `src/validations/` | Instant Continue checks (the server re-checks; keep in step with `requirements.py`) |
| `src/services/` | Address, ABN, vehicle lookups (demo ↔ live via `VITE_*`) |
| `src/components/console/` | Staff assessment console (staff build only) |
| `src/portal/` | Director / joint applicant private portal |

**Adding a screen:**
1. Add it to `contracts/reference-data/screens.json` (with `flows`).
2. Create the component.
3. Register it in `src/screens/registry.ts`.
4. Add requirements and section mapping on the API if needed.

## Design system (web)

Tokens live only in `apps/web/src/styles/variables.css`; `npm run lint:css` (stylelint, part of `npm run lint`) fails on hex colours outside that file, font sizes off the scale and literal z-index values. Design language: `docs/design/UX_AUDIT.md` section 1. Copy: `docs/CONTENT_STYLE.md`.

**Tokens**
- **Brand palette (docs/brand/README.md):** `--brand-purple | -blue | -violet | -magenta`, `--midnight`, `--slate`, `--cool-grey`, `--light-grey`, `--off-white`; gradients `--grad-primary | -secondary | -light | -background | -tile`, `--title-grad`. Logo: `brand/BrandLogo`; business details: `constants/brand.ts` and `brand/BrandFooter`.
- **Page and surfaces:** `--bg0` (Off White with a pale lilac wash), `--bg1` (solid lilac), `--surface-card | -input | -inner | -hover | -active | -accent`, `--surface-sheet` (opaque 96%, every overlay), `--surface-bar` (BtnRow), `--scrim` (45% dark), `--white`, `--on-accent`.
- **Brand:** `--accent` #7C3AED, `--accent2`, `--accent-soft`, `--deep`, `--accentg` (blue to purple fills behind white text), `--accentg-h` (progress fills, Primary gradient), `--accentg-deep`. Primary buttons are solid `--accent`, hover `--deep`. `--cta` and `--hover` are legacy aliases of `--accent`.
- **Text:** `--text0` (primary), `--text1` (body), `--text2` (labels, ≥ 4.5:1 on the wash), `--text-small` (anything under 13px on glass), `--text-placeholder`.
- **Status:** `--green | --yellow | --red` for icons, fills and borders; **text uses `--green-text | --yellow-text | --red-text`** (≥ 4.5:1). Tints: `*bg`, `*border`.
- **Borders:** `--border` (structure), `--border2` (interactive outlines), `--glass-border`.
- **Shadows:** `--card-shadow(-hover)`, `--glow-sm | md | lg`, `--shadow-accent`, `--shadow-sheet`, `--shadow-modal`.
- **Focus:** every interactive element gets `outline: var(--focus-ring); outline-offset: var(--focus-offset)` on `:focus-visible` (global.css); inputs add `--focus-halo`. Never remove an outline without replacing it.
- **Type (self hosted Sora for `--font-display` headings and headline figures, Inter for `--font-body`):** `--fs-11 | 12 | 13 | 14 | 16 | 18 | 24 | 28 | 32`, nothing else and nothing under 11px. Labels 11 uppercase, body 14, card titles 16, titles 28 (24 on phone).
- **Radii:** `--r6 | r8` (inputs) `| r12` (buttons) `| r14 | r16 | r22` (cards) `| r24 | r32 | r-pill` (chips).
- **Spacing:** `--sp4` to `--sp36`. **Sizes:** `--control-h` 46, `--control-h-sm` 36, `--control-h-lg` 52, `--tap-min` 44 (smallest tap target).
- **Z-index (use nothing else):** `--z-above` 1 / `--z-above-2` 2 (local), `--z-rail` 40, `--z-bar` 50, `--z-fab` 60, `--z-drawer` 80, `--z-overlay` 90, `--z-popover` 100, `--z-toast` 110.
- **Layout:** `--sidebar-w`, `--topbar-h`, `--content-px | py | pb`, `--btnrow-h` (live height of the floating BtnRow; floating buttons and page padding use it).

**Shared components (use these, don't build bespoke ones)**
- `common/Button`: `<Button variant="primary|secondary|ghost|danger-ghost|link" size="sm|md|lg" icon={LucideIcon} iconRight={…} loading block>`. One primary per view. `BtnPrimary` / `BtnGhost` are the BtnRow Continue / Back wrappers.
- `common/Button` `BtnRow`: the floating bar. After a blocked Continue it marks every missing field inline (`.field-invalid`, `.field-missing-msg`), scrolls to and focuses the first, and lists what's missing ("N answers needed · Show" on phone). Rules and their `target` selectors: `validations/screenRequirements.ts`. **Never disable Continue**: for local checks use `common/useGuardedContinue(missing, onContinue)` and pass `missing` / `blockedAt` to BtnRow.
- `ui/Sheet`: `<Sheet variant="modal|sheet|drawer">` and `<Modal>`: portal to body, scrim, focus trap, Escape, focus return, bottom sheet on phone, hides the Anika button, FloatingScrollNav and BtnRow while open. Props: `title`, `description`, `header`, `footer`, `ariaLabel`, `className`, `size`. Every dialog, sheet and drawer uses it. `ui/overlay.ts` `useOverlay` for custom popovers.
- `forms/FormField`: `<FormField label hint error required htmlFor as="field|group">` links the label to its control (id generated). `as="group"` renders a fieldset for chips and cards. (FormValidationLayer also links any leftover `.fld` label as a safety net.)
- `forms/PhoneInput`: every mobile number. Accepts 04…, +614…, 4…; stores E.164; one hint (`MOBILE_HINT`). Helpers in `forms/phone.ts`.
- `forms/MoneyInput`: every dollar amount. Thousands separators on blur, decimal keypad, `allowNegative` adds a Profit / Loss toggle.
- `forms/ChoiceCard` / `ChoiceGrid` / `CondCard`: label around a real radio (checkbox with `multiple`). Never put buttons inside a card.
- `forms/Chip`: toggle button with `aria-pressed`. `forms/ToggleSwitch`: `role="switch"`; pass `label` when it isn't inside a `<label>`. `forms/Stepper`: pass `label`. `forms/RangeSlider`: native range input; pass `ariaLabel` when there's no visible label. `forms/DateSelect`: popover that flips up, bottom sheet on phone. `forms/FormField` `CheckItem`: consent ticks.
- `ui/StatTile` / `StatTiles`: one neutral tile; `tone` only for meaningful values.
- `ui/LenderCard` `LenderLogo`: real file from `public/lender-logos` when present, else one monogram per lender.
- `common/AnikaPanel`, `AnikaInsightCard`: static text renders at once; `stream` only for text streamed from the LLM.

**Build flags:** `src/constants/env.ts` `IS_DEMO` (`VITE_DEMO=on`) gates every demo notice and prototype tool; never print an env var name to customers. Production and customer builds fail without `VITE_LICENSEE_NAME`, `VITE_LICENSEE_ABN`, `VITE_ACL_NUMBER`, `VITE_CREDIT_GUIDE_URL`, `VITE_PRIVACY_URL` (vite.config.ts; documented in `apps/web/.env.example`).

## Python services (`services/api`, `services/llm`)

- Python 3.12, dependencies with **uv** (`uv add …`; commit `uv.lock`). Ruff clean (`make lint`), line length 140.
- **API layers:** `api/v1/*` (routes, thin) → `services/*` (logic) → `db/models.py`; Pydantic schemas in `api/schemas/` define the contract. Every new table or column needs an Alembic migration (`alembic revision --autogenerate`, then review it).
- **Tests:** the API uses real Postgres + Redis (`tests/conftest.py`); the LLM service mocks the Anthropic client and never touches the network.
- **Engines:** `app/engine/` was ported from JavaScript with exact parity. Keep the `js.py` / `_compat.py` helpers where the code relies on JS semantics (rounding, truthiness, string formatting).

## Commit conventions

Short imperative summary, with an optional area prefix: `API: …`, `Web: …`, `LLM: …`, `Engine: …`, `Infra: …`, `Fix: …`.
