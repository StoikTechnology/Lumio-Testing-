/**
 * DEMO ENGINE: the Lumio API's Python code (services/api/app/demo) running in Pyodide in a Web Worker.
 * One worker per tab, started as soon as the page loads (src/demo/boot.ts) so Python is warming
 * up while the customer reads the first screen. Requests wait until it is ready.
 */
import type { EngineStatus, FromWorker, ToWorker } from './protocol';

export interface EngineResponse {
  status: number;
  headers: Record<string, string>;
  body: ArrayBuffer;
}

let worker: Worker | null = null;
let status: EngineStatus = { state: 'loading', percent: 0 };
const statusListeners = new Set<(s: EngineStatus) => void>();
const pending = new Map<number, { resolve: (r: EngineResponse) => void; reject: (e: Error) => void }>();
let nextId = 1;
let readyResolve: () => void = () => {};
let readyReject: (e: Error) => void = () => {};
const ready = new Promise<void>((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
ready.catch(() => { /* reported through the status */ });

function setStatus(next: EngineStatus): void {
  status = next;
  statusListeners.forEach(fn => fn(next));
}

/** Follow Python's start-up (progress, ready, failed). Returns an unsubscribe function. */
export function onStatus(fn: (s: EngineStatus) => void): () => void {
  statusListeners.add(fn);
  fn(status);
  return () => statusListeners.delete(fn);
}

/** The published Pyodide files and the Python bundle live next to the page (never a CDN). */
const assetBase = (): string => new URL('pyodide/', document.baseURI).href;

export function start(): void {
  if (worker) return;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'lumio-python' });
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.type === 'progress') setStatus({ state: 'loading', percent: m.percent });
    else if (m.type === 'ready') { setStatus({ state: 'ready', ms: m.ms }); readyResolve(); }
    else if (m.type === 'failed') { setStatus({ state: 'failed', message: m.message }); readyReject(new Error(m.message)); }
    else if (m.type === 'response') {
      const p = pending.get(m.id);
      pending.delete(m.id);
      p?.resolve({ status: m.status, headers: m.headers, body: m.body });
    }
  };
  worker.onerror = (e: ErrorEvent) => {
    const message = e.message || 'The demo engine stopped';
    setStatus({ state: 'failed', message });
    readyReject(new Error(message));
    pending.forEach(p => p.reject(new Error(message)));
    pending.clear();
  };
  const init: ToWorker = { type: 'init', base: assetBase() };
  worker.postMessage(init);
}

/** One API request answered by the Python runtime (waits for it to start). */
export async function request(method: string, path: string, headers: Record<string, string>, body: ArrayBuffer | null): Promise<EngineResponse> {
  start();
  await ready;
  const id = nextId++;
  return new Promise<EngineResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const msg: ToWorker = { type: 'request', id, method, path, headers, body };
    worker!.postMessage(msg, body ? [body] : []);
  });
}
