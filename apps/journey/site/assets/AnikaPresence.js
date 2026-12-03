import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { t as useStreamingText } from "./AnikaPanel-BNU82adc.js";

const { jsx, jsxs } = jsxRuntime();
const portrait = new URL("./anika-welcome-portrait-original.webp", import.meta.url).href;

const mark = new URL("./anika-brand-mark.png", import.meta.url).href;

export function AnikaAvatar({ size = 44, className = "", showPortrait = size >= 64 }) {
  return jsx("span", {
    className: `anika-presence ${showPortrait ? "anika-portrait" : "anika-mark"} ${className}`,
    style: { "--anika-size": `${size}px` },
    "aria-hidden": true,
    children: jsx("img", { src: showPortrait ? portrait : mark, alt: "", draggable: false }),
  });
}

export function AnikaSpeech({ message, animate = true }) {
  const { text, typing } = useStreamingText(message, animate, 36);
  if (!animate) return message;
  return jsxs("span", {
    className: "anika-speech",
    children: [
      jsx("span", { className: "sr-only", children: message }),
      jsx("span", { "aria-hidden": true, className: "anika-speech-spacer", children: message }),
      jsxs("span", { "aria-hidden": true, className: "anika-speech-visible", children: [
        text,
        typing && jsx("span", { className: "ap-cursor" }),
      ] }),
    ],
  });
}
