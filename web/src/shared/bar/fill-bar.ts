import { useEffect, useRef } from 'react';

/* A page of the core putting words in its bar, without sending them. */

const FILL = 'ismou:fill-bar';

export const fillBar = (text: string) =>
  window.dispatchEvent(new CustomEvent(FILL, { detail: text }));

export function useBarFill(fill: (text: string) => void) {
  const latest = useRef(fill);
  latest.current = fill;
  useEffect(() => {
    const onFill = (event: Event) => latest.current((event as CustomEvent<string>).detail);
    window.addEventListener(FILL, onFill);
    return () => window.removeEventListener(FILL, onFill);
  }, []);
}
