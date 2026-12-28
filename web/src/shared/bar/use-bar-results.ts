import type { Locale } from '@ismou-workspace/contracts';
import { formatPointer } from '@ismou-workspace/contracts';
import type { BarCommand } from '@ismou-workspace/core-contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import type { LocalSearchResults } from '../answer/answer-props';
import { entityRow } from '../search/entity-row';
import { type Search, useEverythingSearch } from '../search/use-everything-search';
import { fetchCommands, fetchSettingsEntries } from './bar.api';
import type { BarRow } from './bar-row';
import { commandUrl, type MatchedCommand, matchCommands, matchSettings } from './match';
import type { BarHostLink } from './use-bar-bridge';

/** How long the settings' entries are good for. */
const SETTINGS_FRESH_MS = 5 * 60_000;

const PER_GROUP = 5;

/** A group of rows of one source, in its fixed rank. */
export interface Section {
  id: string;
  title: string;
  rows: BarRow[];
  /** Sections of one type beside each other show as one. */
  type?: string;
}

export interface BarActions {
  /** Goes to an address; with `newTab`, in a tab of its own. */
  go: (url: string, newTab: boolean) => void;
  core: (action: Extract<BarCommand['run'], { kind: 'core' }>['action']) => void;
  /** Runs a command of the host page. */
  page: (command: string, text?: string) => void;
}

const absolute = (path: string) => new URL(path, window.location.origin).href;

/** What the host page finds itself; kept in memory only, and sent nowhere. */
function useLocalResults(host: BarHostLink | undefined, query: string) {
  const [found, setFound] = useState<LocalSearchResults & { query: string }>();
  const searches = host?.context?.localSearch === true;
  const search = host?.searchLocally;

  useEffect(() => {
    if (!searches || !search || !query) return;
    let stale = false;
    void search(query).then((results) => {
      if (!stale) setFound({ ...results, query });
    });
    return () => {
      stale = true;
    };
  }, [searches, search, query]);

  return found?.query === query ? found : undefined;
}

function commandRow({ command, text }: MatchedCommand, { go, core }: BarActions): BarRow {
  return {
    id: `command:${command.id}`,
    title: command.label,
    media: { icon: command.icon },
    run: (newTab) => {
      if (command.run.kind === 'core') core(command.run.action);
      else go(commandUrl(command.run.url, text), newTab);
    },
  };
}

/** The sections of the entities found, one per provider of each type, in the types' order. */
function entitySections(
  search: Search,
  locale: string,
  seeAll: (app: string) => string,
  { go }: BarActions,
): Section[] {
  return search.groups.flatMap((group) => {
    const definition = search.types.find(({ id }) => id === group.type);
    if (!definition) return [];
    const chunks = search.results.filter(({ type }) => type === group.type);
    const sections: Section[] = group.providers.flatMap((providerId) => {
      const chunk = chunks.find(({ provider }) => provider.id === providerId);
      if (!chunk?.entities.length) return [];
      return [
        {
          id: `entities:${group.type}:${providerId}`,
          type: group.type,
          title: group.app.name,
          rows: chunk.entities.map((entity): BarRow => {
            const url = entity.url ?? group.app.searchUrl;
            return {
              id: `${group.type}:${providerId}:${formatPointer(entity)}`,
              ...entityRow(definition, entity, locale, chunk.provider),
              run: (newTab) => {
                if (url) go(url, newTab);
              },
            };
          }),
        },
      ];
    });
    const { searchUrl } = group.app;
    const found = chunks.reduce((sum, chunk) => sum + chunk.entities.length, 0);
    if (searchUrl && (found > PER_GROUP || chunks.some(({ more }) => more))) {
      sections.push({
        id: `more:${group.type}`,
        title: '',
        rows: [
          {
            id: `more:${group.type}`,
            title: seeAll(group.app.name),
            media: { app: group.app.iconUrl },
            run: (newTab) => go(searchUrl, newTab),
          },
        ],
      });
    }
    return sections;
  });
}

export interface BarResultsOptions {
  /** What is written, trimmed. */
  query: string;
  /** Only an open bar reads anything. */
  open: boolean;
  locale: Locale;
  host: BarHostLink | undefined;
  actions: BarActions;
}

/**
 * The sections of the bar, best match first: the host's own results, commands, entities by type,
 * settings. Each shows as it arrives.
 */
export function useBarResults({ query, open, locale, host, actions }: BarResultsOptions) {
  const t = useMessages().bar;
  const commands = useQuery({
    queryKey: ['bar', 'commands', locale],
    queryFn: ({ signal }) => fetchCommands(locale, signal),
    enabled: open,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const settings = useQuery({
    queryKey: ['settings', 'index', locale],
    queryFn: ({ signal }) => fetchSettingsEntries(locale, signal),
    enabled: open,
    staleTime: SETTINGS_FRESH_MS,
  });
  const searched = open ? query : '';
  const { search, settled, retry } = useEverythingSearch(searched, host?.appId);
  const local = useLocalResults(host, searched);

  const sections: Section[] = [];
  const add = (id: string, title: string, rows: BarRow[]) => {
    if (rows.length) sections.push({ id, title, rows: rows.slice(0, PER_GROUP) });
  };

  if (host && local) {
    add(
      'local',
      host.name,
      local.locked
        ? [
            {
              id: 'local:locked',
              title: t.unlock(host.name),
              media: { icon: 'lock' },
              run: () => actions.go(new URL('/', host.url).href, false),
            },
          ]
        : local.results.map((result, index) => ({
            id: `local:${index}`,
            title: result.title,
            ...(result.subtitle && { detail: result.subtitle }),
            media: { icon: result.icon },
            run: (newTab) => {
              if (result.path) actions.go(new URL(result.path, host.url).href, newTab);
              else if (result.command) actions.page(result.command, query);
            },
          })),
    );
  }

  if (open) {
    const pageCommands: BarRow[] = (host?.context?.commands ?? [])
      .filter(
        (command) =>
          matchCommands(
            [
              {
                id: command.name,
                label: command.label,
                keywords: command.keywords,
              } as BarCommand,
            ],
            query,
          ).length > 0,
      )
      .map((command) => ({
        id: `page:${command.name}`,
        title: command.label,
        media: { icon: command.icon },
        run: () => actions.page(command.name),
      }));
    const matched = query
      ? matchCommands(commands.data?.commands ?? [], query).map((one) => commandRow(one, actions))
      : [];
    add('commands', t.commands, [...pageCommands, ...matched]);
  }

  if (searched) sections.push(...entitySections(search, locale, t.seeAll, actions));

  if (searched && settings.data) {
    add(
      'settings',
      t.settings,
      matchSettings(settings.data, searched).map((setting) => ({
        id: `settings:${setting.id}`,
        title: setting.label,
        detail: setting.app,
        media: { app: setting.iconUrl },
        run: (newTab) => actions.go(absolute(setting.path), newTab),
      })),
    );
  }

  const appNames = (types: readonly string[]) => [
    ...new Set(search.groups.filter(({ type }) => types.includes(type)).map(({ app }) => app.name)),
  ];
  const answered = (type: string, providerId: string) =>
    search.results.some((one) => one.type === type && one.provider.id === providerId) ||
    search.failed.some((one) => one.type === type && one.providerId === providerId);
  const current = search.query === searched;

  return {
    sections,
    /** The apps still searching, and those that didn't answer. */
    waiting:
      searched && current && !search.done
        ? appNames(
            search.groups
              .filter(({ type, providers }) => providers.some((id) => !answered(type, id)))
              .map(({ type }) => type),
          )
        : [],
    failed: searched && current ? appNames(search.failed.map(({ type }) => type)) : [],
    settled,
    retry,
  };
}
