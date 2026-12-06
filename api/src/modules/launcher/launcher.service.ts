import {
  type AccountWithPermissions,
  APP_PROTOCOL_PATHS,
  appEndpoint,
  CORE_ACCOUNT_PAGE_PATH,
  CORE_ADMIN_PAGE_PATH,
  CORE_BRAND_ICON_PATHS,
  isAdminPermission,
  type Launcher,
  type LauncherEntry,
} from '@ismou-workspace/contracts';
import type { AppService } from '../apps/app.service';

export interface LauncherServiceOptions {
  coreUrl: string;
  appService: AppService;
}

/**
 * What an account can open from the app switcher: its Account and the listed apps, then under
 * "Show more" those seldom opened themselves (an editor other apps send people to, a bridge),
 * then Admin, always last.
 */
export function createLauncherService({ coreUrl, appService }: LauncherServiceOptions) {
  const coreEndpoint = (path: string) => new URL(path, coreUrl).toString();

  const accountEntry: LauncherEntry = {
    id: 'account',
    kind: 'account',
    name: 'Account',
    url: coreEndpoint(CORE_ACCOUNT_PAGE_PATH),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.account),
  };
  const adminEntry: LauncherEntry = {
    id: 'admin',
    kind: 'admin',
    name: 'Admin',
    url: coreEndpoint(CORE_ADMIN_PAGE_PATH),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.admin),
    more: true,
  };

  return {
    build({ permissions }: AccountWithPermissions): Launcher {
      const appEntries = appService.list().map(
        (app): LauncherEntry => ({
          id: app.id,
          kind: 'app',
          name: app.name,
          url: app.url,
          iconUrl: appEndpoint(app.url, APP_PROTOCOL_PATHS.icon),
          ...(app.listed ? {} : { more: true }),
        }),
      );
      return {
        entries: [
          accountEntry,
          ...appEntries.filter((entry) => !entry.more),
          ...appEntries.filter((entry) => entry.more),
          // Administration comes last: it is where few people go, and rarely.
          ...(permissions.some(isAdminPermission) ? [adminEntry] : []),
        ],
      };
    },
  };
}

export type LauncherService = ReturnType<typeof createLauncherService>;
