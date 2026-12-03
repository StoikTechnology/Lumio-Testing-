/**
 * The demo build (`npm run build:demo`, mode `demo`, VITE_DEMO_RUNTIME=pyodide): the journey and the
 * staff console answered by the Lumio API's own Python code running in the browser (docs/DEMO.md).
 *
 *   • defines import.meta.env.VITE_DEMO_RUNTIME for EVERY build, so other builds drop the demo
 *     transport (src/demo) at build time;
 *   • demo only: packages the Python (services/api/scripts/demo_bundle.py → lumio-python.zip), and
 *     publishes it with the Pyodide runtime files from the `pyodide` npm package under pyodide/
 *     (served by the dev server, emitted by the build: the page never loads Python from a CDN);
 *   • demo only: adds src/demo/boot.ts before the app's script (engine start-up, progress, Reset demo);
 *   • VITE_DEMO_ARCHIVES=base64 (`npm run build:artifact`): hosts that won't serve .zip files (claude.ai
 *     artifacts) get each archive as base64 text, <name>.zip.b64.txt; the worker decodes it in memory.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const WEB = fileURLToPath(new URL('../..', import.meta.url))
const BUNDLER = join(WEB, '../../services/api/scripts/demo_bundle.py')
const PY_ZIP = join(WEB, 'node_modules/.lumio-demo/lumio-python.zip')
/** The Pyodide distribution files the page needs (no package wheels: pypdf travels in lumio-python.zip). */
export const PYODIDE_FILES = ['pyodide.mjs', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'] as const
const TYPES: Record<string, string> = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', zip: 'application/zip', json: 'application/json' }

const pyodideDir = (): string => dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))

function bundlePython(): void {
  const python = process.env.PYTHON || 'python3'
  try {
    execFileSync(python, [BUNDLER, '--out', PY_ZIP], { stdio: ['ignore', 'inherit', 'inherit'] })
  } catch (e) {
    throw new Error(`The demo build packages the Python engines with ${python} (set PYTHON to use another interpreter): ${(e as Error).message}`, { cause: e })
  }
}

/** Files published under pyodide/ (name → source path). */
function assets(): Record<string, string> {
  const dir = pyodideDir()
  return { ...Object.fromEntries(PYODIDE_FILES.map(f => [f, join(dir, f)])), 'lumio-python.zip': PY_ZIP }
}

export function lumioDemo(env: Record<string, string>): Plugin {
  const enabled = env.VITE_DEMO_RUNTIME === 'pyodide'
  const base64Archives = enabled && env.VITE_DEMO_ARCHIVES === 'base64'
  return {
    name: 'lumio-demo-runtime',
    config() {
      return {
        define: {
          'import.meta.env.VITE_DEMO_RUNTIME': JSON.stringify(enabled ? 'pyodide' : ''),
          'import.meta.env.VITE_DEMO_ARCHIVES': JSON.stringify(base64Archives ? 'base64' : ''),
        },
        ...(enabled ? { worker: { format: 'es' as const } } : {}),
      }
    },
    buildStart() {
      if (enabled && this.meta.watchMode === false) bundlePython()
    },
    configureServer(server) {
      if (!enabled) return
      bundlePython()
      server.middlewares.use((req, res, next) => {
        const m = /\/pyodide\/([\w.-]+)$/.exec((req.url ?? '').split('?')[0])
        const file = m ? assets()[m[1]] : undefined
        if (!file || !existsSync(file)) { next(); return }
        res.setHeader('Content-Type', TYPES[file.split('.').pop() ?? ''] ?? 'application/octet-stream')
        res.end(readFileSync(file))
      })
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return enabled ? [{ tag: 'script', attrs: { type: 'module', src: '/src/demo/boot.ts' }, injectTo: 'head' }] : []
      },
    },
    generateBundle() {
      if (!enabled) return
      for (const [name, file] of Object.entries(assets())) {
        const source = readFileSync(file)
        if (base64Archives && name.endsWith('.zip')) {
          this.emitFile({ type: 'asset', fileName: `pyodide/${name}.b64.txt`, source: source.toString('base64') })
        } else {
          this.emitFile({ type: 'asset', fileName: `pyodide/${name}`, source })
        }
      }
    },
  }
}
