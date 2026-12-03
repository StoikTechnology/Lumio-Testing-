/**
 * Messages between the page (src/demo/engine.ts) and the Python worker (src/demo/worker.ts).
 */

/** Page → worker. */
export type ToWorker =
  | { type: 'init'; base: string }
  | { type: 'request'; id: number; method: string; path: string; headers: Record<string, string>; body: ArrayBuffer | null };

/** Worker → page. */
export type FromWorker =
  | { type: 'progress'; percent: number }
  | { type: 'ready'; ms: number }
  | { type: 'failed'; message: string }
  | { type: 'response'; id: number; status: number; headers: Record<string, string>; body: ArrayBuffer };

/** What the page shows while Python starts. */
export type EngineStatus =
  | { state: 'loading'; percent: number }
  | { state: 'ready'; ms: number }
  | { state: 'failed'; message: string };
