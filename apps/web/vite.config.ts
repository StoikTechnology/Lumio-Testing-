import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lumioDemo } from './scripts/demo/vitePluginDemo'

const contracts = fileURLToPath(new URL('../../contracts', import.meta.url))
const lenderLogoDir = fileURLToPath(new URL('./public/lender-logos', import.meta.url))

/** Licensee details every customer facing build must carry (legal disclosures, Credit Guide, Privacy Policy). */
export const REQUIRED_LICENSEE_ENV = [
  'VITE_LICENSEE_NAME',
  'VITE_LICENSEE_ABN',
  'VITE_ACL_NUMBER',
  'VITE_CREDIT_GUIDE_URL',
  'VITE_PRIVACY_URL',
] as const

/**
 * Fails `vite build` for production and customer builds when the licensee details are empty
 * (DS-5, DS-6). Development (`vite`, `--mode development`) and demo builds (VITE_DEMO=on) are
 * exempt: they show clearly marked sample licensee values instead.
 */
function licenseeGuard(env: Record<string, string>, command: string, mode: string): Plugin {
  return {
    name: 'lumio-licensee-guard',
    buildStart() {
      const demo = env.VITE_DEMO === 'on'
      if (command !== 'build' || mode === 'development' || demo) return
      const missing = REQUIRED_LICENSEE_ENV.filter(k => !(env[k] ?? '').trim())
      if (missing.length) {
        this.error(
          `Missing licensee details for a ${mode} build: ${missing.join(', ')}.\n` +
          'Set them in the build environment (see apps/web/.env.example). Customers must never see placeholder legal details.',
        )
      }
    },
  }
}

/** `import logos from 'virtual:lender-logos'`: the files in public/lender-logos, so missing logos fall back without a 404. */
function lenderLogos(): Plugin {
  const id = 'virtual:lender-logos'
  const resolved = '\0' + id
  return {
    name: 'lumio-lender-logos',
    resolveId: (source) => (source === id ? resolved : null),
    load(loadId) {
      if (loadId !== resolved) return null
      let files: string[]
      try {
        files = readdirSync(lenderLogoDir).filter(f => /\.(png|svg|webp|jpe?g)$/i.test(f))
      } catch {
        files = []
      }
      return `export default ${JSON.stringify(files)};`
    },
  }
}

/** Preloads the self-hosted brand fonts (latin) the first paint needs: Inter (body) and Sora (headings) (DS-24). */
const PRELOAD_FONTS = [/inter-latin-wght-normal.*\.woff2$/, /sora-latin-wght-normal.*\.woff2$/]
function preloadFonts(): Plugin {
  let base = '/'
  return {
    name: 'lumio-preload-fonts',
    apply: 'build',
    configResolved(config) { base = config.base },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {})
        return PRELOAD_FONTS
          .map(re => files.find(f => re.test(f)))
          .filter((f): f is string => Boolean(f))
          .map(file => ({ tag: 'link', attrs: { rel: 'preload', href: `${base}${file}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head-prepend' as const }))
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // The journey has no engines of its own: every estimate comes from the Lumio API.
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('VITE_'))) } as Record<string, string>
  if (command === 'build' && !env.VITE_LUMIO_API_URL) {
    console.warn('\n⚠  VITE_LUMIO_API_URL is not set: this build cannot reach the Lumio API (estimates, saving). Set it for any deployed build.\n')
  }
  return {
    plugins: [react(), licenseeGuard(env, command, mode), lenderLogos(), preloadFonts(), lumioDemo(env)],
    resolve: {
      alias: { '@contracts': contracts },
    },
    server: {
      fs: { allow: ['.', contracts] },
    },
  }
})
