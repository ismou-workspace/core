import {
  type AccountWithPermissions,
  APP_PROTOCOL_PATHS,
  appEndpoint,
  CORE_ACCOUNT_PAGE_PATH,
  CORE_ADMIN_PAGE_PATH,
  CORE_BRAND_ICON_PATHS,
  isAdminPermission,
  type Launcher,
  type LauncherAssistant,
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
 * then Admin, always last. And the platform's assistant, shown in every app: the first app, in
 * the apps' order, that offers itself as one (see docs/architecture/assistant.md in the SDK).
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
      const apps = appService.list();
      const assistantApp = apps.find((app) => app.assistant !== null);
      const assistant: LauncherAssistant | null = assistantApp?.assistant
        ? {
            appId: assistantApp.id,
            name: assistantApp.name,
            iconUrl: appEndpoint(assistantApp.url, APP_PROTOCOL_PATHS.icon),
            embedUrl: appEndpoint(assistantApp.url, assistantApp.assistant.embed),
          }
        : null;
      const appEntries = apps.map(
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
        assistant,
      };
    },
  };
}

export type LauncherService = ReturnType<typeof createLauncherService>;
