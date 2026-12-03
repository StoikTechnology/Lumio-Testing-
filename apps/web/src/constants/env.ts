/**
 * Build flags, read once from import.meta.env. Import these instead of reading VITE_* directly.
 *
 *   IS_DEMO   VITE_DEMO=on. Demo and prototype helpers (sample catalogue notes, demo register hints,
 *             "Open their page (demo)", visible verification codes, "Try sample payslips", "Preview
 *             only" notices) render ONLY when this is true. Off in .env.customer and .env.production.
 *             VITE_PROTOTYPE_TOOLS=on is accepted as a legacy alias.
 *
 * Never print an environment variable name in customer copy: say what the customer can do instead.
 */
// `?.`: outside Vite (the node test runner) import.meta.env is undefined.
const env: Partial<ImportMetaEnv> = import.meta.env ?? {};

export const IS_DEMO: boolean = env.VITE_DEMO === 'on' || env.VITE_PROTOTYPE_TOOLS === 'on';

/** Development server (vite dev), as opposed to a built bundle. */
export const IS_DEV: boolean = !!env.DEV;
