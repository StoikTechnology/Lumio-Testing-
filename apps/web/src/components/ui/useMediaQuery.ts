import { useEffect, useState } from 'react';

/** Live result of a CSS media query (false on the server). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Phone layout (≤ 640px): bottom sheets, collapsed missing list. */
export const PHONE_QUERY = '(max-width: 640px)';
