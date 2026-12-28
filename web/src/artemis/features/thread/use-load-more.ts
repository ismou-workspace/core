import type { ConversationPages } from '@ismou-workspace/artemis-contracts/client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Reads the page before (or after) as the thread's end of that side comes into view; read before,
 * the thread keeps its place. Give `ref` to a mark at that side of the thread.
 */
export function useLoadMore(pages: ConversationPages, side: 'before' | 'after') {
  const has = side === 'before' ? pages.hasBefore : pages.hasAfter;
  const [mark, ref] = useState<HTMLElement | null>(null);
  const [loading, setLoading] = useState(false);
  const kept = useRef<{ height: number; top: number; first: string | undefined }>(undefined);
  const latest = useRef(pages);
  latest.current = pages;

  const load = useCallback(async () => {
    // The mark, its wrapper (the thread's log), then the box that scrolls.
    const scroller = mark?.parentElement?.parentElement;
    const { messages, loadBefore, loadAfter } = latest.current;
    if (side === 'before' && scroller) {
      kept.current = {
        height: scroller.scrollHeight,
        top: scroller.scrollTop,
        first: messages[0]?.id,
      };
    }
    setLoading(true);
    try {
      await (side === 'before' ? loadBefore() : loadAfter());
    } catch {
      // Asked again when the mark comes into view again.
    } finally {
      setLoading(false);
    }
  }, [mark, side]);

  const first = pages.messages[0]?.id;
  useLayoutEffect(() => {
    const scroller = mark?.parentElement?.parentElement;
    const before = kept.current;
    if (!scroller || !before || first === before.first) return;
    kept.current = undefined;
    scroller.scrollTop = scroller.scrollHeight - before.height + before.top;
  }, [mark, first]);

  useEffect(() => {
    if (!mark || !has || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void load();
    });
    observer.observe(mark);
    return () => observer.disconnect();
  }, [mark, has, load]);

  return { ref, has, loading };
}
