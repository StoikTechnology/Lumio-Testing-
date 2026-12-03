# Lumio Finance brand (v1.0)

The source is the brand guide image, `docs/brand/lumio-brand-guide-v1.png`. This page is how the web app (`apps/web`) applies it. Copy rules (name, tagline, business details) are in `docs/CONTENT_STYLE.md`, section Brand.

## Logo files

All in `apps/web/src/assets/brand/`:

| File | Use |
|---|---|
| `lumio-logo.svg` | Primary logo for light backgrounds (sidebar, phone top bar, portal, Create account, Dashboard, footer) |
| `lumio-logo-dark.svg` | Logo for Midnight or other dark backgrounds |
| `lumio-mark.svg` | The ring on its own |
| `lumio-app-icon.svg` | Rounded square app icon. Copied to `apps/web/public/favicon.svg`; `public/apple-touch-icon.png` (180px) is rendered from it |

These SVGs are **recreations** of the artwork in the brand guide. The wordmark is built from Sora outlines by `apps/web/scripts/brand/make_logo.py`. When the official vector files are available, replace them **with the same file names** (and regenerate `public/favicon.svg` and `public/apple-touch-icon.png`). No code changes are needed.

In code, use `<BrandLogo />` (`src/components/brand/BrandLogo.tsx`) and the paths in `src/constants/brand.ts`. Never import the SVGs directly into a screen.

### Usage rules (brand guide sections 04 to 06)

- Keep clear space around the logo (`--logo-clear`, 12px in the app).
- Minimum width 120px on the web (`--logo-w-sm`), 148px in the sidebar (`--logo-w`). The app icon is never smaller than 64px except as the browser favicon.
- Never recolour, stretch, outline or add effects (shadows, glows, opacity) to the logo. Use the dark version on dark backgrounds rather than changing colours.

## Colour palette

Tokens in `apps/web/src/styles/variables.css` (the only file where literal colours are allowed).

| Brand colour | Hex | Token | Role in the app |
|---|---|---|---|
| Lumio Purple | #7C3AED | `--brand-purple`, `--accent` | Primary buttons, selection, links, focus ring |
| Electric Blue | #2563FF | `--brand-blue`, `--blue` | Secondary accent; start of `--accentg` and `--title-grad` |
| Violet | #A855F7 | `--brand-violet`, `--accent2` | Gradients, decorative borders and dots. Not for text (3.96:1 on white) |
| Magenta | #EC4899 | `--brand-magenta` | Gradient glow only. Not for text |
| Midnight | #0A0F2C | `--midnight`, `--text0` | Headings and primary text |
| Slate | #1E293B | `--slate` | Neutral reference. Body text uses `--text1` #334155, one step lighter on the same scale, for long copy |
| Cool Grey | #64748B | `--cool-grey`, `--text-placeholder` | Icons, placeholders. Labels use `--text2` #556275 (Cool Grey deepened to stay ≥ 4.5:1 on lilac tints) |
| Light Grey | #E2E8F0 | `--light-grey`, `--border` | Structural borders (`--border` is Slate at 9% so it reads as Light Grey on glass) |
| Off White | #F8FAFC | `--off-white`, `--page-solid` | Page background under the wash |
| White | #FFFFFF | `--white` | Cards (frosted glass) and text on purple |

Status colours (`--green`, `--yellow`, `--red` and their `-text` versions) are semantic and unchanged.

### Contrast

- Text on purple: white on #7C3AED is 5.7:1; on the hover #6D28D9, 7.1:1.
- `--accentg` (fills behind white text) runs Electric Blue → Lumio Purple → #6D28D9: every stop is at least 4.8:1 with white.
- Midnight on Off White 17.9:1; `--text1` 11:1; `--text2` ≥ 4.9:1 on the lilac tints; `--text-small` ≥ 6.6:1.
- Violet and Magenta never carry text.

## Gradients (brand guide section 08)

| Guide | Token | Use |
|---|---|---|
| Primary (purple → violet → magenta glow) | `--grad-primary`, `--accentg-h` | Progress bars, the accent line on Anika Live and the staff console |
| Secondary (electric blue → purple) | `--grad-secondary`, `--accentg`, `--title-grad` | Fills behind white text (avatars, toggles, Anika button), the gradient word in titles |
| Light (lilac → pink → ice) | `--grad-light`, `--grad-tile` | Icon tiles (IconBadge), the Create account and Dashboard brand panels |
| Background (very pale lilac → white) | `--grad-background`, `--bg0` | The page wash |

Keep gradients calm: this is a finance app. One gradient element per component at most.

## Typography

- **Sora** (`--font-display`): screen titles, card titles, headline figures (repayments, stat tiles, the sidebar progress number), the tagline. Weights 500 to 700.
- **Inter** (`--font-body`): everything else (body, labels, inputs, buttons).
- Both are self hosted from npm (`@fontsource-variable/sora`, `@fontsource-variable/inter`), imported in `src/main.tsx` and preloaded by `vite.config.ts` (`preloadFonts`). Never load them from the Google Fonts CDN. Every build (customer, staff, demo, artifact) ships the font files.

## Icons

The guide's soft 3D service icons are illustrations. The app keeps **lucide** line icons, in purple, on pale tiles with the Light gradient (`IconBadge`, `--grad-tile`). Don't add image icons.

## Components

- Primary button: solid Lumio Purple, white text, `--r12`; hover `--deep` #6D28D9; pressed `--deep-press`.
- Secondary button: purple outline on white.
- Focus: `--focus-ring` (2px Lumio Purple) on every interactive element.
- ChoiceCard selected: purple border and ring on a purple tint.
- Footer: `<BrandFooter />` (`src/components/brand/BrandFooter.tsx`), a slim bar under the main content on desktop and a list at the foot of the phone navigation drawer, from `BUSINESS_CONTACTS` in `src/constants/brand.ts`.

## Not applied in the app

- The dark website example (Midnight hero with light ribbons) is for marketing. The app stays light.
- The guide's photographic hero and 3D service icons aren't used.
