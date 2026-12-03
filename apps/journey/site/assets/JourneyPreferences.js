import { s as jsxRuntime, mt as reactModule, yt as interop, x as missingForStep } from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs } = jsxRuntime();
const { useEffect, useRef, useState } = interop(reactModule(), 1);
const themeKey = "lumio-journey-theme";

function initialTheme() {
  try {
    const saved = localStorage.getItem(themeKey);
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemePreference({ welcome = false }) {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => {
    document.documentElement.dataset.lumioTheme = theme;
    try { localStorage.setItem(themeKey, theme); } catch {}
  }, [theme]);
  useEffect(() => {
    const update = event => setTheme(event.detail);
    window.addEventListener("lumio-theme-change", update);
    return () => window.removeEventListener("lumio-theme-change", update);
  }, []);
  return jsxs("fieldset", { className: "journey-theme" + (welcome ? " journey-theme-welcome" : ""), children: [
    jsx("legend", { className: "sr-only", children: "Colour theme" }),
    ...["light", "dark"].map(value => jsx("button", {
      type: "button", "aria-pressed": theme === value, onClick: () => window.dispatchEvent(new CustomEvent("lumio-theme-change", { detail: value })),
      children: value === "light" ? "Light" : "Dark",
    }, value)),
  ] });
}

const assistedStages = new Set(["loandetails","business","financials","businessal","profile","income","assets","liabilities","expenses"]);
const controlSelector = "input:not([type=hidden]), select, textarea, button[aria-pressed], [role=checkbox], [role=radio]";

export function useSectionScroll(stage, state, assessment) {
  const latest = useRef(null);
  latest.current = { stage, state, assessment };
  const pending = useRef(null);
  const frame = useRef(0);
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    pending.current = null;
  }, [stage]);

  function hasMissing(card) {
    const current = latest.current;
    return missingForStep(current.stage, current.state, current.assessment).some(({target}) => {
      if (!target) return false;
      try { return !!card.querySelector(target) || card.matches(target); }
      catch { return false; }
    }) || !!card.querySelector(":invalid");
  }

  function remember(event) {
    if (!assistedStages.has(stage)) return;
    const control = event.target.closest(controlSelector);
    const card = control?.closest(".screen-enter > .card, .screen-enter > div > .card");
    if (!card) return;
    if (pending.current?.card === card) return;
    pending.current = hasMissing(card) ? {card, control} : null;
  }

  function check(event, discrete = false) {
    const target = event.target;
    const active = pending.current;
    if (!active?.card.contains(target)) return;
    if (!discrete && event.relatedTarget && active.card.contains(event.relatedTarget)) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (pending.current !== active || latest.current.stage !== stage || !active.card.isConnected) return;
      if (!discrete && document.activeElement !== document.body && active.card.contains(document.activeElement)) return;
      if (hasMissing(active.card)) return;
      const focused = document.activeElement;
      const cards = [...active.card.parentElement.children];
      const next = cards.slice(cards.indexOf(active.card) + 1).find(element =>
        element.getClientRects().length && element.matches(".card") && element.querySelector(controlSelector)
      );
      pending.current = null;
      if (!next || (focused && focused !== document.body && !active.card.contains(focused))) return;
      next.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  }

  return {
    onFocusCapture: remember,
    onPointerDownCapture: remember,
    onBlurCapture: event => check(event),
    onChange: event => {
      if (event.target.matches("select, input[type=checkbox], input[type=radio]")) check(event, true);
    },
    onClick: event => {
      if (event.target.closest("button[aria-pressed], [role=checkbox], [role=radio]")) check(event, true);
    },
  };
}
