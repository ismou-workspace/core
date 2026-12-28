import type { PageActionResult } from '@ismou-workspace/artemis-contracts';
import {
  BAR_LIMITS,
  type BarEmbedMessage,
  type BarHost,
  barMessage,
  embedTrustsHello,
  type LauncherEntry,
  type PageContext,
  type PageEntity,
  parseHostMessage,
} from '@ismou-workspace/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionInput, AnswerHost, LocalSearchResults } from '../answer/answer-props';

/** Whether this page is in another's frame. */
export const isFramed = () => window.parent !== window;

export interface Opening {
  /** Each opening, to tell them apart. */
  seq: number;
  mode: 'search' | 'ask';
  text: string;
  attach: PageEntity[];
}

/** The app hosting the bar, once it is trusted. */
export interface BarHostLink extends BarHost, AnswerHost {
  /** One per hello: names the page to Artemis. */
  pageId: string;
  context: PageContext | undefined;
  opening: Opening | undefined;
  navigate: (path: string) => void;
  close: () => void;
}

const NOTHING: LocalSearchResults = { locked: false, results: [] };

/**
 * The embed's side of the bar bridge (see the SDK's `docs/architecture/bar.md`). It trusts only
 * its parent, from the origin of an app of the launcher that `hello` names, and then that origin
 * alone. `open` fills the field: nothing is asked or run because of it.
 */
export function useBarBridge(entries: readonly LauncherEntry[] | undefined) {
  const [host, setHost] = useState<BarHost & { pageId: string }>();
  const [context, setContext] = useState<PageContext>();
  const [opening, setOpening] = useState<Opening>();
  const origin = useRef<string>(undefined);
  const waiting = useRef(new Map<string, (found: LocalSearchResults) => void>());
  const running = useRef(new Map<string, (result: PageActionResult) => void>());
  const latest = useRef(entries);
  latest.current = entries;
  const loaded = entries !== undefined;

  const post = useCallback((message: BarEmbedMessage) => {
    if (origin.current) window.parent.postMessage(message, origin.current);
  }, []);

  useEffect(() => {
    if (!loaded || !isFramed()) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const message = parseHostMessage(event.data);
      if (!message) return;
      if (message.type === 'hello') {
        if (origin.current && origin.current !== event.origin) return;
        const trusted = embedTrustsHello({
          fromParent: true,
          origin: event.origin,
          host: message.host,
          entries: latest.current ?? [],
        });
        if (!trusted) return;
        origin.current = event.origin;
        setHost((previous) => ({
          ...message.host,
          pageId: previous?.pageId ?? crypto.randomUUID(),
        }));
        return;
      }
      if (event.origin !== origin.current) return;
      switch (message.type) {
        case 'context':
          setContext(message.context);
          return;
        case 'open':
          setOpening((previous) => ({
            seq: (previous?.seq ?? 0) + 1,
            mode: message.mode,
            text: message.text,
            attach: message.attach,
          }));
          return;
        case 'action-result': {
          const { channel: _channel, version: _version, type: _type, callId, ...result } = message;
          running.current.get(callId)?.(result);
          running.current.delete(callId);
          return;
        }
        case 'local-results':
          waiting.current.get(message.callId)?.({
            locked: message.locked,
            results: message.results,
          });
          waiting.current.delete(message.callId);
          return;
      }
    };
    window.addEventListener('message', receive);
    // Says nothing: any origin may hear it, only a listed app's hello is taken.
    window.parent.postMessage(barMessage({ type: 'ready' }), '*');
    return () => window.removeEventListener('message', receive);
  }, [loaded]);

  const searchLocally = useCallback(
    (query: string) =>
      new Promise<LocalSearchResults>((resolve) => {
        const callId = crypto.randomUUID();
        const done = (found: LocalSearchResults) => {
          clearTimeout(timer);
          resolve(found);
        };
        const timer = setTimeout(() => {
          waiting.current.delete(callId);
          resolve(NOTHING);
        }, BAR_LIMITS.localSearchMs);
        waiting.current.set(callId, done);
        post(barMessage({ type: 'local-search', callId, query: query.slice(0, 100) }));
      }),
    [post],
  );

  const runAction = useCallback(
    (action: string, input: ActionInput) =>
      new Promise<PageActionResult>((resolve) => {
        const callId = crypto.randomUUID();
        running.current.set(callId, resolve);
        post(barMessage({ type: 'run-action', callId, action, input }));
      }),
    [post],
  );

  const link: BarHostLink | undefined = host && {
    ...host,
    context,
    opening,
    searchLocally,
    runAction,
    runCommand: (command, text) =>
      post(
        barMessage({
          type: 'run-command',
          callId: crypto.randomUUID(),
          command,
          ...(text !== undefined && { text: text.slice(0, BAR_LIMITS.textLength) }),
        }),
      ),
    navigate: (path) => post(barMessage({ type: 'navigate', path })),
    close: () => post(barMessage({ type: 'close' })),
  };
  return link;
}
