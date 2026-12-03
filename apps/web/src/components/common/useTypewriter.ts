import { useEffect, useState } from 'react';

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Reveals `message` character by character only when `stream` is true and motion is allowed.
 * Otherwise the full text is returned straight away (static copy is never typed out, DS-17).
 */
export function useTypewriter(message: string, stream: boolean, charMs = 12): { text: string; typing: boolean } {
  const animate = stream && !!message && !reducedMotion();
  const [shown, setShown] = useState<{ message: string; n: number }>({ message, n: animate ? 0 : message.length });

  useEffect(() => {
    if (!animate) return undefined;
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setShown({ message, n: Math.min(i, message.length) });
      if (i >= message.length) clearInterval(id);
    }, charMs);
    return () => clearInterval(id);
  }, [animate, message, charMs]);

  if (!animate) return { text: message, typing: false };
  const n = shown.message === message ? shown.n : 0;
  return { text: message.slice(0, n), typing: n < message.length };
}
