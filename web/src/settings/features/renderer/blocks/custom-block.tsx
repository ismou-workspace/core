import {
  SETTINGS_FRAME_CHANNEL,
  SETTINGS_FRAME_VERSION,
  type SettingsBlock,
  SettingsFrameMessageSchema,
  type SettingsHostMessage,
} from '@ismou-workspace/contracts';
import { PageState, Surface } from '@ismou-workspace/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

/** A page that says nothing for this long is taken as one that can't be framed. */
export const FRAME_READY_MS = 10_000;

/** The address's parameter holding the framed page's own page. */
export const FRAME_PAGE_PARAM = 'frame';

const SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals';

const envelope = { channel: SETTINGS_FRAME_CHANNEL, version: SETTINGS_FRAME_VERSION } as const;

/** A page of the app's own, framed (`settings-frame.ts` for what the two say). */
export function CustomBlock({ block }: { block: Extract<SettingsBlock, { block: 'custom' }> }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [search, setSearch] = useSearchParams();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [height, setHeight] = useState(320);
  const [dialog, setDialog] = useState(false);
  const origin = URL.canParse(block.path) ? new URL(block.path).origin : undefined;
  const page = useRef(search.get(FRAME_PAGE_PARAM));
  page.current = search.get(FRAME_PAGE_PARAM);

  const send = useCallback(
    (message: SettingsHostMessage) => {
      if (origin) frame.current?.contentWindow?.postMessage(message, origin);
    },
    [origin],
  );

  const view = useCallback(() => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const top = Math.max(0, -rect.top);
    const shown = Math.max(0, Math.min(window.innerHeight, rect.bottom) - Math.max(rect.top, 0));
    send({ ...envelope, type: 'view', top, height: shown });
  }, [send]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      // Only that frame's window, speaking from the app's own origin.
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      const message = SettingsFrameMessageSchema.safeParse(event.data);
      if (!message.success) return;
      const { data } = message;
      if (data.type === 'ready') {
        setState('ready');
        send({ ...envelope, type: 'hello', page: page.current });
        view();
      } else if (data.type === 'height') setHeight(data.height);
      else if (data.type === 'dialog') setDialog(data.open);
      else {
        setSearch(
          (params) => {
            const next = new URLSearchParams(params);
            if (data.page === null) next.delete(FRAME_PAGE_PARAM);
            else next.set(FRAME_PAGE_PARAM, data.page);
            return next;
          },
          { replace: true },
        );
      }
    };
    window.addEventListener('message', receive);
    window.addEventListener('scroll', view, true);
    window.addEventListener('resize', view);
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('scroll', view, true);
      window.removeEventListener('resize', view);
    };
  }, [origin, send, view, setSearch]);

  useEffect(() => {
    if (state !== 'loading') return;
    const timer = setTimeout(() => setState('failed'), FRAME_READY_MS);
    return () => clearTimeout(timer);
  }, [state]);

  // The framed dialog holds the screen: Settings stops scrolling behind it.
  useEffect(() => {
    const main = frame.current?.closest<HTMLElement>('[data-page]');
    if (!dialog || !main) return;
    main.style.overflow = 'hidden';
    return () => {
      main.style.overflow = '';
    };
  }, [dialog]);

  if (!origin || state === 'failed') {
    return (
      <Surface>
        <a href={block.fallback.path} className="underline">
          {block.fallback.label}
        </a>
      </Surface>
    );
  }
  return (
    <>
      {dialog && <div aria-hidden data-veil className="fixed inset-0 z-local-1 bg-backdrop" />}
      {state === 'loading' && <PageState state="loading" />}
      <iframe
        ref={frame}
        src={block.path}
        title={block.title}
        sandbox={SANDBOX}
        allow="clipboard-write"
        style={{ height: state === 'ready' ? height : 0 }}
        className="relative z-local-2 w-full border-0"
      />
    </>
  );
}
