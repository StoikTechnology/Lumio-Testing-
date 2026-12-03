/**
 * DEMO BOOT (demo build only; vite.config.ts injects it before the app's own script).
 *
 *   • starts the Python engine at once, so it warms up while the first screen is read;
 *   • forgets the previous visit's application: the demo keeps everything in memory, so a reload
 *     starts a new demo (the browser's session storage would still point at the old one);
 *   • signs the staff console in with the demo's staff user (the console stays closed until opened);
 *   • shows "Getting Anika ready…" with progress, then a small Demo chip with "Reset demo".
 */
import './demo.css';
import { onStatus, start } from './engine';
import { demoRequest } from './transport';
import type { EngineStatus } from './protocol';

const STAFF_KEY = 'ul.lumio.staff.v1';
const DEMO_STAFF_TOKEN = 'demo-staff';

function forgetPreviousVisit(): void {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith('ul.lumio.')) sessionStorage.removeItem(k);
    sessionStorage.setItem(STAFF_KEY, DEMO_STAFF_TOKEN);
  } catch { /* storage blocked: nothing to forget */ }
}

/** Reset demo: a fresh engine and journey (reload without the portal link, if one is open). */
function resetDemo(): void {
  forgetPreviousVisit();
  window.location.replace(`${window.location.pathname}${window.location.search}`);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function mount(): void {
  const root = el('div', 'demo-status');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  const dot = el('span', 'demo-status__dot');
  dot.setAttribute('aria-hidden', 'true');
  const label = el('span', 'demo-status__label', 'Getting Anika ready…');
  const bar = el('span', 'demo-status__bar');
  const fill = el('span', 'demo-status__fill');
  bar.appendChild(fill);
  bar.setAttribute('aria-hidden', 'true');
  const reset = el('button', 'demo-status__reset', 'Reset demo');
  reset.type = 'button';
  reset.title = 'Start again with a new application. Everything in this demo stays in this browser tab.';
  reset.addEventListener('click', resetDemo);
  root.append(dot, label, bar, reset);
  document.body.appendChild(root);

  let settle: ReturnType<typeof setTimeout> | undefined;
  onStatus((s: EngineStatus) => {
    root.dataset.state = s.state;
    if (s.state === 'loading') {
      label.textContent = `Getting Anika ready… ${s.percent}%`;
      fill.style.width = `${s.percent}%`;
    } else if (s.state === 'ready') {
      label.textContent = 'Anika is ready';
      fill.style.width = '100%';
      clearTimeout(settle);
      settle = setTimeout(() => { root.dataset.state = 'idle'; label.textContent = 'Demo'; }, 2500);
    } else {
      label.textContent = "Anika couldn't start in this browser. Try the latest Chrome, Edge, Firefox or Safari.";
    }
  });
}

forgetPreviousVisit();
start();
// For the browser console and end-to-end tests: await __lumioDemo.request('GET', '/v1/reference/aion-sections')
Object.assign(window, { __lumioDemo: { request: demoRequest } });
if (document.body) mount();
else document.addEventListener('DOMContentLoaded', mount, { once: true });
