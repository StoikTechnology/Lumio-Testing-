/**
 * DEMO TRANSPORT: `fetch` for the demo build. src/integrations/lumio/client.ts sends every API call
 * here when VITE_DEMO_RUNTIME=pyodide; the request is answered by the API's own Python code in a Web
 * Worker (src/demo/engine.ts) and comes back as a normal Response, so the client is unchanged.
 */
import { request } from './engine';

export interface DemoCall {
  method: string;
  path: string;
  status: number;
  body: unknown;
}

declare global {
  interface Window {
    /** Set by end-to-end tests (Playwright expose_function) to see the demo's API traffic. */
    __lumioDemoTap?: (call: DemoCall) => void;
  }
}

const aborted = (): DOMException => new DOMException('The request was aborted', 'AbortError');

async function encode(init: RequestInit): Promise<{ headers: Record<string, string>; body: ArrayBuffer | null }> {
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => { headers[k] = v; });
  if (init.body == null) return { headers, body: null };
  // FormData (document uploads) is encoded exactly as the browser would send it: multipart with a boundary.
  const req = new Request('https://demo.invalid/', { method: 'POST', body: init.body });
  const type = req.headers.get('content-type');
  if (type && !headers['content-type']) headers['content-type'] = type;
  return { headers, body: await req.arrayBuffer() };
}

function tap(method: string, path: string, status: number, body: ArrayBuffer): void {
  if (typeof window.__lumioDemoTap !== 'function') return;
  let json: unknown;
  try { json = body.byteLength ? JSON.parse(new TextDecoder().decode(body)) : null; } catch { json = null; }
  window.__lumioDemoTap({ method, path, status, body: json });
}

/** `fetch(url, init)` answered by the in-browser Lumio API. */
export async function demoFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const signal = init.signal;
  if (signal?.aborted) throw aborted();
  const u = new URL(url, window.location.href);
  const method = (init.method || 'GET').toUpperCase();
  const path = `${u.pathname}${u.search}`;
  const { headers, body } = await encode(init);
  const res = await request(method, path, headers, body);
  if (signal?.aborted) throw aborted();
  tap(method, path, res.status, res.body);
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
}

/** Direct access for tests and the browser console: `await __lumioDemo.request('GET', '/v1/…')`. */
export async function demoRequest(method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<{ status: number; body: unknown }> {
  const res = await demoFetch(path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
