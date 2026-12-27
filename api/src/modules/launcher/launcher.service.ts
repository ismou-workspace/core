import {
  isAdminPermission,
  type Launcher,
  type LauncherAssistant,
  type LauncherEntry,
} from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_ACCOUNT_PAGE_PATH,
  CORE_ADMIN_PAGE_PATH,
  CORE_ASSISTANT_EMBED_PATH,
  CORE_BRAND_ICON_PATHS,
  CORE_HOME_PAGE_PATH,
} from '@ismou-workspace/core-contracts';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';

export interface LauncherServiceOptions {
  coreUrl: string;
  appService: AppService;
  /** Whether Artemis can answer: a model's provider is set up. */
  assistantAvailable: () => boolean;
}

/**
 * What an account can open from the app switcher: Artemis, then the listed apps, then under "Show
 * more" its Account, those seldom opened themselves (an editor other apps send people to, a
 * bridge), then Admin, always last. And the assistant shown in every app: the core's Artemis, once
 * it can answer (see docs/architecture/assistant.md in the SDK).
 */
export function createLauncherService({
  coreUrl,
  appService,
  assistantAvailable,
}: LauncherServiceOptions) {
  const coreEndpoint = (path: string) => new URL(path, coreUrl).toString();

  const artemisEntry: LauncherEntry = {
    id: ARTEMIS_APP_ID,
    kind: 'app',
    name: 'Artemis',
    url: coreEndpoint(CORE_HOME_PAGE_PATH),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.artemis),
  };
  const assistant: LauncherAssistant = {
    appId: ARTEMIS_APP_ID,
    name: artemisEntry.name,
    iconUrl: artemisEntry.iconUrl,
    embedUrl: coreEndpoint(CORE_ASSISTANT_EMBED_PATH),
  };
  const accountEntry: LauncherEntry = {
    id: 'account',
    kind: 'account',
    name: 'Account',
    url: coreEndpoint(CORE_ACCOUNT_PAGE_PATH),
    iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.account),
    more: true,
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
      const appEntries = apps.map(
        (app): LauncherEntry => ({
          id: app.id,
          kind: 'app',
          name: app.name,
          url: app.url,
          iconUrl: app.iconUrl,
          ...(app.listed ? {} : { more: true }),
        }),
      );
      return {
        entries: [
          artemisEntry,
          ...appEntries.filter((entry) => !entry.more),
          accountEntry,
          ...appEntries.filter((entry) => entry.more),
          // Administration comes last: it is where few people go, and rarely.
          ...(permissions.some(isAdminPermission) ? [adminEntry] : []),
        ],
        assistant: assistantAvailable() ? assistant : null,
      };
    },
  };
}

export type LauncherService = ReturnType<typeof createLauncherService>;
