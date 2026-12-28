import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

/** How long a field a search led to stays lit. */
export const HIGHLIGHT_MS = 2000;

/** `?field=<id>`: scrolls to it and lights it, once the page is there. */
export function useFieldHighlight(ready: boolean) {
  const [search] = useSearchParams();
  const id = search.get('field');
  useEffect(() => {
    if (!ready || !id) return;
    const field = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(id)}"]`);
    if (!field) return;
    field.scrollIntoView?.({ block: 'center' });
    field.classList.add('bg-tint-soft');
    field.dataset.lit = 'true';
    const timer = setTimeout(() => {
      field.classList.remove('bg-tint-soft');
      delete field.dataset.lit;
    }, HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [ready, id]);
}
