import { useEffect, useState } from 'react';
import { subscribe, snapshot } from './client';

/** Live view of the journey's sync with the Lumio API (save indicator, console, statuses). */
export function useLumioSync() {
  const [s, setS] = useState(snapshot);
  useEffect(() => subscribe(setS), []);
  return s;
}
