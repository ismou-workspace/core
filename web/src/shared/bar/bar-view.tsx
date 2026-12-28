import { PlatformMessages, useAppSession, useLauncher } from '@ismou-workspace/app-react';
import {
  CAPABILITIES_QUERY_KEY,
  fetchCapabilities,
} from '@ismou-workspace/artemis-contracts/client';
import { CORE_PROTOCOL_PATHS, type LauncherEntry, originOf } from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Bar, BarZone, Launcher, Notice, Results, Skeleton } from '@ismou-workspace/ui';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ComponentType,
  type KeyboardEvent,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router';
import { useMessages } from '../../translations';
import type { AnswerPanelProps } from '../answer/answer-props';
import { signOut } from '../api/sessions.api';
import { setCurrentPreferences } from '../session/use-current-session';
import { setCompactRows } from './bar.api';
import type { BarGroup, BarRow } from './bar-row';
import { ConfirmationGuard } from './confirmation-guard';
import { useBarFill } from './fill-bar';
import { placeGroups } from './group-order';
import { type BarHostLink, isFramed } from './use-bar-bridge';
import { type BarActions, type Section, useBarResults } from './use-bar-results';
import { useOnline } from './use-online';

const PER_GROUP = 5;
/** The row asking Artemis, after all the others. */
const ASK = 'ask';

export interface BarViewProps {
  /** Artemis's answer panel; without one, nothing can be asked. */
  answer?: ComponentType<AnswerPanelProps> | undefined;
  /** The app framing the bar. */
  host?: BarHostLink | undefined;
  /** The router of the core's page drawing it; without one, the browser loads each address. */
  navigate?: ((path: string) => void) | undefined;
  /** What the field holds at first. */
  initialText?: string | undefined;
}

/** Sections of one type that ended up beside each other, as one group. */
function merged(sections: readonly Section[]): BarGroup[] {
  const groups: (BarGroup & { type?: string | undefined })[] = [];
  for (const { id, title, rows, type } of sections) {
    const last = groups.at(-1);
    if (type && last?.type === type) {
      last.results = [...last.results, ...rows].slice(0, PER_GROUP);
    } else {
      groups.push({ id, type, ...(title && { title }), results: rows.slice(0, PER_GROUP) });
    }
  }
  return groups;
}

/**
 * The one bar of the core's pages and of the page apps frame: the closed bar, and above it the
 * results, the commands and Artemis's answer.
 */
export function BarView({ answer: Answer, host, navigate, initialText = '' }: BarViewProps) {
  const t = useMessages().bar;
  const locale = useLocale();
  const framed = isFramed();
  const online = useOnline();
  const session = useAppSession();
  const queryClient = useQueryClient();
  const launcher = useLauncher();
  const { pathname } = useLocation();
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);

  const [value, setValue] = useState(initialText);
  // Framed, the bar is what the frame is: it is open while it shows.
  const [expanded, setOpen] = useState(initialText !== '');
  const open = framed || expanded;
  const [chosen, setChosen] = useState<{ query: string; id: string }>();
  const [question, setQuestion] = useState<AnswerPanelProps['question']>();
  const order = useRef<{ query: string; ids: string[] }>({ query: '', ids: [] });
  const query = value.trim();

  const collapse = useCallback(() => {
    setValue('');
    setOpen(false);
    setQuestion(undefined);
    field.current?.blur();
    host?.close();
  }, [host]);

  const go = (url: string, newTab: boolean) => {
    if (newTab) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    const target = new URL(url);
    const path = `${target.pathname}${target.search}${target.hash}`;
    if (host && originOf(url) === originOf(host.url)) host.navigate(path);
    else if (framed) window.open(url, '_top');
    else if (navigate && target.origin === window.location.origin) navigate(path);
    else navigateToUrl(url);
    collapse();
  };

  const actions: BarActions = {
    go,
    page: (command, text) => {
      host?.runCommand(command, text);
      collapse();
    },
    core: (action) => {
      if (action === 'toggle-compact-rows') {
        const compactRows = !session.preferences.compactRows;
        setCurrentPreferences(queryClient, { ...session.preferences, compactRows });
        setCompactRows(compactRows).catch(() =>
          setCurrentPreferences(queryClient, session.preferences),
        );
        collapse();
      } else if (action === 'shortcuts') {
        collapse();
        // The sheet is the platform's, opened by its key once the field is left.
        setTimeout(() => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: '?' })));
      } else {
        void signOut().then(() => {
          const end = new URL(CORE_PROTOCOL_PATHS.endSession, window.location.origin).href;
          if (framed) window.open(end, '_top');
          else navigateToUrl(end);
        });
      }
    },
  };

  const { sections, waiting, failed, settled, retry } = useBarResults({
    query,
    open,
    locale,
    host,
    actions,
  });

  const capabilities = useQuery({
    queryKey: CAPABILITIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchCapabilities(signal),
    enabled: open,
  });
  const asleep = Boolean(capabilities.data?.asleep);
  const ask =
    Answer && !asleep && query
      ? () => {
          setQuestion({
            text: query,
            attach: (host?.opening?.attach ?? []).map(({ type, providerId, ownerId, id, via }) => ({
              type,
              providerId,
              ownerId,
              id,
              via,
            })),
          });
          setValue('');
        }
      : undefined;

  // The groups never move under the selected row (see `placeGroups`).
  const previous = order.current.query === query ? order.current.ids : [];
  const chosenId = chosen?.query === query ? chosen.id : undefined;
  const anchor = chosenId
    ? sections.find(({ rows }) => rows.some(({ id }) => id === chosenId))?.id
    : previous[0];
  const ids = placeGroups(
    previous,
    sections.map(({ id }) => id),
    anchor,
  );
  order.current = { query, ids };
  const groups = open
    ? merged(ids.flatMap((id) => sections.find((section) => section.id === id) ?? []))
    : [];

  const rows = groups.flatMap((group) => group.results as BarRow[]);
  const rowIds = [...rows.map(({ id }) => id), ...(ask ? [ASK] : [])];
  const selected = Math.max(0, chosenId ? rowIds.indexOf(chosenId) : 0);
  const select = (index: number) => {
    const id = rowIds[index];
    if (id) setChosen({ query, id });
  };
  const listed = rows.length > 0 || (ask !== undefined && query !== '');
  const run = (newTab: boolean) => {
    const row = rows[selected];
    if (row) row.run(newTab);
    else ask?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!rowIds.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : rowIds.length - 1;
      select((selected + step) % rowIds.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(event.ctrlKey || event.metaKey);
    } else if (event.key === 'Tab' && !event.shiftKey && ask) {
      event.preventDefault();
      ask();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (value) setValue('');
      else collapse();
    }
  };

  // What the host opened the bar with fills the field, and nothing more.
  const opening = host?.opening;
  useEffect(() => {
    if (!opening) return;
    setValue(opening.text);
    setQuestion(undefined);
    field.current?.focus();
  }, [opening]);

  useBarFill((text) => {
    setValue(text);
    setOpen(true);
    setQuestion(undefined);
    field.current?.focus();
  });

  // A press beside the bar closes it.
  const closer = useRef(collapse);
  closer.current = collapse;
  useEffect(() => {
    if (!open) return;
    const press = (event: PointerEvent) => {
      const { target } = event;
      if (target instanceof Element && !target.closest('[data-bar-zone], [role="menu"]')) {
        closer.current();
      }
    };
    document.addEventListener('pointerdown', press);
    return () => document.removeEventListener('pointerdown', press);
  }, [open]);

  // The messages above the bar keep one way of navigating, whatever is rendered.
  const latestGo = useRef(go);
  latestGo.current = go;
  const openPath = useCallback(
    (path: string) => latestGo.current(new URL(path, window.location.origin).href, false),
    [],
  );

  const entries: readonly LauncherEntry[] = launcher.data?.entries ?? [];
  const here = host
    ? entries.find(({ id }) => id === host.appId)
    : entries.find(({ id, kind }) =>
        pathname.startsWith(CORE_PAGE_PATHS.settings) ? kind === 'settings' : id === 'artemis',
      );
  const answering = Answer && (question || (opening?.mode === 'ask' && !query));
  const nothing = open && settled && query.length > 1 && rows.length === 0;

  return (
    <div data-bar-zone>
      {open && <div aria-hidden className="fixed inset-0 z-local-1 hidden bg-white phone:block" />}
      <BarZone
        above={
          <>
            {open && !online && <Notice tone="warning" title={t.offline} small />}
            {open && asleep && <Notice tone="info" title={t.artemisOffline} small />}
            {answering && (
              <ConfirmationGuard framed={framed}>
                <Suspense fallback={<Skeleton />}>
                  <Answer
                    page={
                      host?.context && {
                        pageId: host.pageId,
                        host: { appId: host.appId, name: host.name, url: host.url },
                        context: host.context,
                      }
                    }
                    question={question}
                    host={host}
                    onNavigate={(url) => go(url, false)}
                    onContinue={(conversationId) =>
                      go(
                        new URL(
                          `${CORE_PAGE_PATHS.home}?conversation=${conversationId}`,
                          window.location.origin,
                        ).href,
                        false,
                      )
                    }
                  />
                </Suspense>
              </ConfirmationGuard>
            )}
            {nothing && (
              <p data-surface className="rounded-box bg-white p-4 text-grey shadow-float">
                {t.noResults(query)}
              </p>
            )}
            {listed && (
              <Results
                id={listId}
                query={value}
                groups={groups}
                selected={selected}
                onSelect={select}
                onOpen={(result) => (result as BarRow).run(false)}
                {...(ask && { onAsk: ask })}
              />
            )}
            {waiting.map((app) => (
              <p key={app} role="status" className="text-center text-grey text-small">
                {t.searching(app)}
              </p>
            ))}
            {failed.map((app) => (
              <Notice
                key={app}
                tone="warning"
                title={t.failed(app)}
                action={{ label: t.retry, onAct: retry }}
                small
              />
            ))}
            <PlatformMessages navigate={openPath} />
          </>
        }
      >
        <Bar
          ref={field}
          app={
            <Launcher
              {...(here && { current: { id: here.id, name: here.name, src: here.iconUrl } })}
              apps={entries.map(({ id, name, url, iconUrl }) => ({
                id,
                name,
                href: url,
                src: iconUrl,
              }))}
              onSelect={({ id, href }) => {
                if (host && id === host.appId) {
                  host.navigate('/');
                  collapse();
                } else go(href, false);
              }}
            />
          }
          value={value}
          onValueChange={(next) => {
            setValue(next);
            setOpen(true);
          }}
          onOpen={() => setOpen(true)}
          onSubmit={() => run(false)}
          asks={Boolean(Answer) && !asleep}
          field={{
            onKeyDown,
            ...(listed && {
              'aria-controls': listId,
              'aria-activedescendant': `${listId}-${selected}`,
            }),
          }}
        />
      </BarZone>
    </div>
  );
}
