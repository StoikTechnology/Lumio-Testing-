# Lumio Customer Dashboard

## Stack

- React 19 and Next.js App Router
- TypeScript and Tailwind CSS
- Static export output in `out/`
- Cloudflare Worker integration in `worker/index.js`

## Requirements

- Node.js 20.9 or later
- npm 10 or later

## Local development

```sh
npm install
npm run dev
```

The dashboard runs locally with the Next.js development server. Authentication and marketplace API access depend on the configured Lumio environment.

## Production build

```sh
npm run build
node scripts/package-marketplace-worker.mjs
```

The static export is written to `out/`. The packaging script creates the Worker bundle in `dist/server/` and copies the export into `dist/client/`.

## Marketplace environment

The Worker reads `LUMIO_MARKETPLACE_SECRET` and `AUTOPASS_SERVICE_TOKEN` from its runtime environment. Set these through the deployment platform's secret manager. Do not commit secret values to this repository or developer bundle.

## Main areas

- `src/features/marketplace/` vehicle discovery, requests, offers and finance details
- `src/features/messaging/` member conversations and appointment reminders
- `src/layouts/` desktop, tablet and mobile shells
- `src/navigation/` dashboard navigation
- `src/shared/` shared UI, finance helpers and modals
- `src/assets/` Lumio and Anika branding, vehicle imagery and contact portraits
- `worker/` authenticated marketplace API proxy and static asset handler

## Responsive breakpoints

Phones use the mobile dashboard shell below 768px. Tablets use a compact navigation rail from 768px through 1179px. Wider screens use the desktop layout.
