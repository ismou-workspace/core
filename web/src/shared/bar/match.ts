import {
  COMMAND_TEXT_PARAM,
  fillPath,
  type SettingsAppList,
  type SettingsScope,
  textSuit,
} from '@ismou-workspace/contracts';
import {
  type BarCommand,
  CORE_PAGE_PATHS,
  CORE_SETTINGS_APP_ID,
} from '@ismou-workspace/core-contracts';

/** Without case or accents: "Réglages" is found by "reglages". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every word typed is somewhere in the texts. */
function matcher(query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return (...texts: string[]) => {
    const all = fold(texts.join(' '));
    return words.every((word) => all.includes(word));
  };
}

export interface MatchedCommand {
  command: BarCommand;
  /** What was typed, for a command that takes it (`?text=`). */
  text?: string;
}

/**
 * The commands for what was typed: those taking a text that looks like theirs first, then those
 * whose words match, then the others taking a text.
 */
export function matchCommands(commands: readonly BarCommand[], query: string): MatchedCommand[] {
  const matches = matcher(query);
  const suit = textSuit(query);
  const suited: MatchedCommand[] = [];
  const named: MatchedCommand[] = [];
  const takers: MatchedCommand[] = [];
  for (const command of commands) {
    if (command.accepts && command.suits && command.suits === suit) {
      suited.push({ command, text: query });
    } else if (matches(command.label, ...command.keywords)) named.push({ command });
    else if (command.accepts) takers.push({ command, text: query });
  }
  return [...suited, ...named, ...takers];
}

/** Where a command leads: its page, with the text it takes. */
export function commandUrl(url: string, text: string | undefined): string {
  if (text === undefined) return url;
  const target = new URL(url);
  target.searchParams.set(COMMAND_TEXT_PARAM, text);
  return target.href;
}

type SettingsApp = SettingsAppList['apps'][number];
interface Entry {
  label: string;
  keywords?: string[] | undefined;
  page: string;
  field?: string | undefined;
  of?: string | undefined;
}

/** The core's own pages have addresses of their own. */
function corePath(scope: SettingsScope, { page, of }: Entry): [string, string | undefined] {
  if (scope === 'account') {
    return page === 'main'
      ? [CORE_PAGE_PATHS.settings, of]
      : [fillPath(CORE_PAGE_PATHS.settingsPage, { page }), of];
  }
  if (page === 'app' && of) return [fillPath(CORE_PAGE_PATHS.adminApp, { appId: of }), undefined];
  const pages: Record<string, string> = {
    people: CORE_PAGE_PATHS.adminPeople,
    apps: CORE_PAGE_PATHS.adminApps,
    backup: CORE_PAGE_PATHS.adminBackup,
  };
  return [pages[page] ?? CORE_PAGE_PATHS.admin, of];
}

/** The address of a settings entry's page, its field lit. */
export function settingsPath(app: SettingsApp, scope: SettingsScope, entry: Entry): string {
  const { id: appId } = app;
  let path: string;
  let of = entry.of;
  if (appId === CORE_SETTINGS_APP_ID) [path, of] = corePath(scope, entry);
  else {
    const [top, sub] =
      scope === 'administration'
        ? [CORE_PAGE_PATHS.adminService, CORE_PAGE_PATHS.adminServicePage]
        : app.place === 'sources'
          ? [CORE_PAGE_PATHS.settingsSource, CORE_PAGE_PATHS.settingsSourcePage]
          : [CORE_PAGE_PATHS.settingsApp, CORE_PAGE_PATHS.settingsAppPage];
    path =
      entry.page === 'main' ? fillPath(top, { appId }) : fillPath(sub, { appId, page: entry.page });
  }
  const params = new URLSearchParams({
    ...(of && { of }),
    ...(entry.field && { field: entry.field }),
  });
  return params.size ? `${path}?${params}` : path;
}

export interface MatchedSetting {
  id: string;
  label: string;
  app: string;
  iconUrl: string;
  path: string;
}

export function matchSettings(index: SettingsAppList, query: string): MatchedSetting[] {
  const matches = matcher(query);
  return index.apps.flatMap((app) =>
    (['account', 'administration'] as const).flatMap((scope) => {
      const read = app.scopes[scope];
      if (read?.state !== 'ready') return [];
      return read.overview.entries
        .filter((entry) => matches(entry.label, ...(entry.keywords ?? [])))
        .map((entry) => {
          const path = settingsPath(app, scope, entry);
          return {
            id: `${path}:${entry.label}`,
            label: entry.label,
            app: app.name,
            iconUrl: app.iconUrl,
            path,
          };
        });
    }),
  );
}
