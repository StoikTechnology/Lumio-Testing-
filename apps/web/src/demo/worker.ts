/**
 * DEMO WORKER: CPython (Pyodide, WebAssembly) running the Lumio API's Python code in memory.
 *
 *   1. loads Pyodide from the files published next to the page (pyodide/: pyodide.mjs,
 *      pyodide.asm.js/.wasm, python_stdlib.zip, pyodide-lock.json; never a CDN),
 *   2. unpacks pyodide/lumio-python.zip (services/api/scripts/demo_bundle.py: the engines, journey
 *      rules, demo runtime, the LLM service's rules parser, reference data, pypdf),
 *   3. answers each request with app.demo.runtime.handle(method, path, headers, body).
 *
 * Download progress is measured on the large files as they stream in.
 */
import type { PyodideAPI } from 'pyodide';
import type { FromWorker, ToWorker } from './protocol';

interface WorkerScope {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  fetch: typeof fetch;
}
const scope = self as unknown as WorkerScope;
const post = (m: FromWorker, transfer: Transferable[] = []): void => scope.postMessage(m, transfer);

/** Approximate sizes (bytes) for progress before Content-Length is known. */
const TRACKED: Record<string, number> = { 'pyodide.asm.wasm': 8_650_000, 'python_stdlib.zip': 2_430_000, 'lumio-python.zip': 650_000 };
const DOWNLOAD_SHARE = 80; // percent of the bar for downloads; the rest is starting Python and loading Lumio
const received: Record<string, number> = {};
const totals: Record<string, number> = { ...TRACKED };
let lastPercent = -1;

function report(extra = 0): void {
  const got = Object.keys(TRACKED).reduce((n, k) => n + Math.min(received[k] ?? 0, totals[k]), 0);
  const all = Object.keys(TRACKED).reduce((n, k) => n + totals[k], 0);
  const percent = Math.min(99, Math.round((got / all) * DOWNLOAD_SHARE + extra));
  if (percent !== lastPercent) { lastPercent = percent; post({ type: 'progress', percent }); }
}

/** Builds for hosts that don't serve .zip (claude.ai artifacts) ship each archive as base64 text. */
const BASE64_ARCHIVES = import.meta.env.VITE_DEMO_ARCHIVES === 'base64';

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text.trim());
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Count the bytes of the large files as Pyodide (and this worker) fetch them.
const realFetch = scope.fetch.bind(self);
scope.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const name = url.split('?')[0].split('/').pop() ?? '';
  if (BASE64_ARCHIVES && name.endsWith('.zip')) {
    const text = await realFetch(`${url.split('?')[0]}.b64.txt`, init);
    if (!text.ok) return new Response(null, { status: text.status, statusText: text.statusText });
    const bytes = decodeBase64(await text.text());
    if (name in TRACKED) { totals[name] = bytes.byteLength; received[name] = bytes.byteLength; report(); }
    return new Response(bytes, { status: 200, headers: { 'content-type': 'application/zip', 'content-length': String(bytes.byteLength) } });
  }
  const res = await realFetch(input, init);
  if (!(name in TRACKED) || !res.body) return res;
  const length = Number(res.headers.get('content-length'));
  if (length > 0) totals[name] = length;
  received[name] = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) { received[name] += chunk.byteLength; report(); ctl.enqueue(chunk); },
  });
  return new Response(res.body.pipeThrough(counter), { status: res.status, statusText: res.statusText, headers: res.headers });
};

const BOOT = `
import json, sys, zoneinfo
sys.path[:0] = ["/lumio/services/api", "/lumio/site-packages"]
zoneinfo.reset_tzpath(["/lumio/zoneinfo"])
from app.demo import routes  # registers the routes
from app.demo.runtime import handle as _handle

def lumio_handle(method, path, headers, body):
    status, out_headers, out = _handle(method, path, headers.to_py(), None if body is None else body.to_bytes())
    return status, json.dumps(out_headers), out

# Warm up: import and run the engines once, so the customer's first estimate is quick.
_handle("POST", "/v1/estimate", {}, b'{"state": {"loanUse": "personal"}}')
`;

let py: PyodideAPI | null = null;
let handle: ((method: string, path: string, headers: Record<string, string>, body: Uint8Array | undefined) => { toJs(): [number, string, Uint8Array]; destroy(): void }) | null = null;

async function boot(base: string): Promise<void> {
  const t0 = performance.now();
  report();
  const bundle = scope.fetch(`${base}lumio-python.zip`).then(r => {
    if (!r.ok) throw new Error(`lumio-python.zip: HTTP ${r.status}`);
    return r.arrayBuffer();
  });
  const { loadPyodide } = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as typeof import('pyodide');
  py = await loadPyodide({
    indexURL: base,
    stdout: (s: string) => console.log(`[python] ${s}`),
    stderr: (s: string) => console.warn(`[python] ${s}`),
  });
  report(8);
  py.unpackArchive(await bundle, 'zip', { extractDir: '/' });
  py.runPython(BOOT);
  handle = py.globals.get('lumio_handle');
  post({ type: 'ready', ms: Math.round(performance.now() - t0) });
}

function answer(m: Extract<ToWorker, { type: 'request' }>): void {
  let status = 500;
  let headers: Record<string, string> = { 'content-type': 'application/json' };
  let body: ArrayBuffer;
  try {
    const out = handle!(m.method, m.path, m.headers, m.body ? new Uint8Array(m.body) : undefined)  // undefined → None (null would be JsNull);
    const [s, h, b] = out.toJs();
    out.destroy();
    status = s;
    headers = JSON.parse(h) as Record<string, string>;
    body = b.slice().buffer;
  } catch (e) {
    console.error(e);
    body = new TextEncoder().encode(JSON.stringify({ error: { code: 'internal_error', message: String(e), details: null } })).buffer;
  }
  post({ type: 'response', id: m.id, status, headers, body }, [body]);
}

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'init') {
    boot(m.base).catch((err: unknown) => {
      console.error(err);
      post({ type: 'failed', message: err instanceof Error ? err.message : String(err) });
    });
  } else if (m.type === 'request') {
    answer(m);
  }
};
