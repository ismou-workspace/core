import { isAdminPermission, type Launcher, type LauncherEntry } from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_BRAND_ICON_PATHS,
  CORE_PAGE_PATHS,
  type EnrolledApp,
} from '@ismou-workspace/core-contracts';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { AppConsentRepository } from '../consents/app-consent.repository';

export interface LauncherServiceOptions {
  coreUrl: string;
  /** The core's version, `1.0.3`: the launcher's footer names the platform as `1.0`. */
  version: string;
  appService: Pick<AppService, 'list'>;
  consents: Pick<AppConsentRepository, 'exists'>;
}

/** An app that is a source (a bridge to an outside service): no place of its own to go to. */
export const isSource = (app: Pick<EnrolledApp, 'settings'>) => app.settings?.place === 'sources';

/** The letters the core keeps for its own entries. */
const ARTEMIS_GO_KEY = 'a';
const SETTINGS_GO_KEY = 's';

/**
 * What an account can open: Artemis, then the listed apps, then those seldom opened themselves (an
 * editor other apps send people to), then Settings, always last; sources aren't here. And the bar,
 * and the schemes some app the account allowed opens.
 */
export function createLauncherService({
  coreUrl,
  version,
  appService,
  consents,
}: LauncherServiceOptions) {
  const coreEndpoint = (path: string) => new URL(path, coreUrl).toString();
  const platform = version.split('.').slice(0, 2).join('.');

  const artemisEntry: LauncherEntry = {
    id: ARTEMIS_APP_ID,
    kind: 'app',
    name: 'Artemis',
    url: coreEndpoint(CORE_PAGE_PATHS.home),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.artemis),
    tint: 'pink',
    goKey: ARTEMIS_GO_KEY,
    hasSettings: true,
  };
  const settingsEntry: LauncherEntry = {
    id: 'settings',
    kind: 'settings',
    name: 'Settings',
    url: coreEndpoint(CORE_PAGE_PATHS.settings),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.settings),
    tint: null,
    goKey: SETTINGS_GO_KEY,
    hasSettings: false,
  };

  /** A letter taken twice goes to the first app in order. */
  function appEntries(apps: EnrolledApp[]): LauncherEntry[] {
    const taken = new Set([ARTEMIS_GO_KEY, SETTINGS_GO_KEY]);
    return apps
      .filter((app) => !isSource(app))
      .map((app) => {
        const goKey = app.goKey && !taken.has(app.goKey) ? app.goKey : undefined;
        if (goKey) taken.add(goKey);
        return {
          id: app.id,
          kind: 'app' as const,
          name: app.name,
          url: app.url,
          iconUrl: app.iconUrl,
          tint: app.tint,
          ...(goKey && { goKey }),
          hasSettings: app.settings?.scopes.includes('account') ?? false,
          ...(!app.listed && { more: true }),
        };
      });
  }

  return {
    build({ account, permissions }: AccountWithPermissions): Launcher {
      const apps = appService.list();
      const entries = appEntries(apps);
      const opened = apps
        .filter((app) => consents.exists(account.id, app.id))
        .flatMap((app) => Object.keys(app.opens));
      return {
        entries: [
          artemisEntry,
          ...entries.filter((entry) => !entry.more),
          ...entries.filter((entry) => entry.more),
          settingsEntry,
        ],
        bar: { url: coreEndpoint(CORE_PAGE_PATHS.bar) },
        administers: permissions.some(isAdminPermission),
        version: platform,
        opens: [...new Set(opened)].sort(),
      };
    },
  };
}

export type LauncherService = ReturnType<typeof createLauncherService>;
