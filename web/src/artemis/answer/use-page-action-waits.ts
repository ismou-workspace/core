import {
  PAGE_ACTION_TIMEOUT_MS,
  type PageActionResult,
  type Wait,
} from '@ismou-workspace/artemis-contracts';
import { answerWait, openWaitsOf, type Turn } from '@ismou-workspace/artemis-contracts/client';
import { useEffect, useRef } from 'react';
import { useAnswerMessages } from './translations';

type PageAction = Extract<Wait, { kind: 'page-action' }>;

export interface PageActionWaitsProps {
  conversationId: string | undefined;
  turn: Turn;
  /** The page's load: only it runs the actions asked of it. */
  pageId: string | undefined;
  run: ((name: string, input: PageAction['input']) => Promise<PageActionResult>) | undefined;
}

/** Runs what the answer asks of the page, and tells the answer how it went. */
export function usePageActionWaits({ conversationId, turn, pageId, run }: PageActionWaitsProps) {
  const t = useAnswerMessages().panel;
  const ran = useRef(new Set<string>());
  const parts = turn.answer?.parts;

  useEffect(() => {
    if (conversationId === undefined || !parts || !run) return;
    for (const wait of openWaitsOf(parts)) {
      if (wait.kind !== 'page-action' || wait.pageId !== pageId || ran.current.has(wait.id)) {
        continue;
      }
      ran.current.add(wait.id);
      const closed: PageActionResult = { ok: false, error: t.pageClosed };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<PageActionResult>((resolve) => {
        timer = setTimeout(() => resolve(closed), PAGE_ACTION_TIMEOUT_MS);
      });
      void Promise.race([run(wait.action, wait.input).catch(() => closed), late])
        .then((result) => {
          clearTimeout(timer);
          return answerWait(conversationId, wait.id, {
            kind: 'page-action',
            pageId: wait.pageId,
            result,
          });
        })
        // The answer stopped waiting: nothing to tell it.
        .catch(() => undefined);
    }
  }, [conversationId, parts, pageId, run, t]);
}
