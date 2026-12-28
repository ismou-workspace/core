import type { SettingsAppList, SettingsEntry, SettingsStatus } from '@ismou-workspace/contracts';
import { settingsPath } from '../renderer/settings-path';

type SettingsApp = SettingsAppList['apps'][number];

/** A line leading to an app's page about a source. */
export interface SourceRow {
  key: string;
  title: string;
  iconUrl: string;
  path: string;
  /** How it stands, where the app says it of this one alone. */
  detail?: string | undefined;
  status?: SettingsStatus | undefined;
  /** Why the row is the app's own name: it didn't answer, or the account never opened it. */
  unheard?: 'silent' | 'unopened';
}

function pathTo(app: SettingsApp, entry?: SettingsEntry) {
  const path = settingsPath(
    { appId: app.id, scope: 'account' },
    entry?.page ?? 'main',
    entry?.of,
    'sources',
  );
  if (!entry?.field) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ field: entry.field })}`;
}

function rowsOf(app: SettingsApp, keyword: 'source' | 'source-add'): SourceRow[] {
  const scope = app.scopes.account;
  if (scope?.state !== 'ready') return [];
  const { summary, attention, entries } = scope.overview;
  const found = entries.filter((entry) => entry.keywords?.includes(keyword));
  // The overview speaks for the whole app: of one source only when it has one.
  const alone = keyword === 'source' && found.length === 1;
  return found.map((entry, index) => ({
    key: `${app.id}:${index}`,
    title: entry.label,
    iconUrl: app.iconUrl,
    path: pathTo(app, entry),
    ...(alone && { detail: summary || undefined, status: attention }),
  }));
}

/** A bridge the app's own name stands for: none may vanish, since its page is how it is reached. */
function unheardOf({ place, scopes }: SettingsApp): SourceRow['unheard'] {
  if (place !== 'sources') return undefined;
  if (scopes.account?.state === 'unreachable') return 'silent';
  return scopes.account?.state === 'not-allowed' ? 'unopened' : undefined;
}

/** The sources in use, of whatever app, and the bridges with nothing to say yet. */
export function connectedRows(apps: readonly SettingsApp[]): SourceRow[] {
  return apps.flatMap((app) => {
    const unheard = unheardOf(app);
    if (!unheard) return rowsOf(app, 'source');
    return [{ key: app.id, title: app.name, iconUrl: app.iconUrl, path: pathTo(app), unheard }];
  });
}

/** What can be connected. */
export const connectableRows = (apps: readonly SettingsApp[]) =>
  apps.flatMap((app) => rowsOf(app, 'source-add'));
