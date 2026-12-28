import {
  appEndpoint,
  fillPath,
  isAdminPermission,
  type Locale,
  type ManifestCommand,
} from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  type BarCommand,
  CORE_BRAND_ICON_PATHS,
  CORE_PAGE_PATHS,
  CORE_SETTINGS_APP_ID,
  type EnrolledApp,
} from '@ismou-workspace/core-contracts';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { COMMAND_WORDS, type CommandWords } from './command-words';
import { isSource } from './launcher.service';

export interface CommandServiceOptions {
  coreUrl: string;
  appService: Pick<AppService, 'list' | 'messagesOf'>;
  consents: Pick<AppConsentRepository, 'exists'>;
}

/** What the core's own commands do in the page itself, and their icons. */
const PAGE_COMMANDS = [
  { action: 'toggle-compact-rows', icon: 'rows', words: 'compactRows' },
  { action: 'shortcuts', icon: 'keyboard', words: 'shortcuts' },
  { action: 'sign-out', icon: 'sign-out', words: 'signOut' },
] as const;

/**
 * What the bar offers from anywhere: the commands of the apps the account allowed, "Go to" and
 * "settings" for each app, and the core's own.
 */
export function createCommandService({ coreUrl, appService, consents }: CommandServiceOptions) {
  const coreEndpoint = (path: string) => new URL(path, coreUrl).toString();

  const appOf = ({ id, name, iconUrl }: BarCommand['app']) => ({ id, name, iconUrl });

  /** A command of an app's manifest; none when the app gave it no words. */
  function declared(app: EnrolledApp, locale: Locale) {
    const messages = appService.messagesOf(app.id);
    return (command: ManifestCommand): BarCommand[] => {
      const words = messages?.[locale]?.commands[command.id] ?? messages?.en?.commands[command.id];
      if (!words) return [];
      return [
        {
          id: `${app.id}:${command.id}`,
          app: appOf(app),
          icon: command.icon,
          label: words.label,
          keywords: words.keywords,
          ...(command.shortcut && { shortcut: command.shortcut }),
          ...(command.accepts && { accepts: command.accepts }),
          ...(command.suits && { suits: command.suits }),
          run: { kind: 'open', url: appEndpoint(app.url, command.path) },
        },
      ];
    };
  }

  const open = (
    id: string,
    app: BarCommand['app'],
    icon: string,
    { label, keywords }: CommandWords,
    url: string,
  ): BarCommand => ({
    id: `${CORE_SETTINGS_APP_ID}:${id}`,
    app,
    icon,
    label,
    keywords,
    run: { kind: 'open', url },
  });

  return {
    list({ account, permissions }: AccountWithPermissions, locale: Locale): BarCommand[] {
      const words = COMMAND_WORDS[locale];
      const apps = appService.list();
      const artemis = {
        id: ARTEMIS_APP_ID,
        name: 'Artemis',
        url: coreEndpoint(CORE_PAGE_PATHS.home),
        iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.artemis),
      };
      const core = {
        id: CORE_SETTINGS_APP_ID,
        name: 'Ismou',
        iconUrl: coreEndpoint(CORE_BRAND_ICON_PATHS.settings),
      };
      const listed = apps.filter((app) => app.listed && !isSource(app));

      return [
        ...apps
          .filter((app) => consents.exists(account.id, app.id))
          .flatMap((app) => app.commands.flatMap(declared(app, locale))),
        ...[artemis, ...listed].map((app) =>
          open(`go-${app.id}`, appOf(app), 'arrow-right', words.goTo(app.name), app.url),
        ),
        ...[artemis, ...listed.filter((app) => app.settings?.scopes.includes('account'))].map(
          (app) =>
            open(
              `settings-${app.id}`,
              appOf(app),
              'gear-six',
              words.appSettings(app.name),
              coreEndpoint(fillPath(CORE_PAGE_PATHS.settingsApp, { appId: app.id })),
            ),
        ),
        open(
          'account-settings',
          core,
          'user',
          words.accountSettings,
          coreEndpoint(CORE_PAGE_PATHS.settings),
        ),
        open(
          'sources',
          core,
          'plugs-connected',
          words.sources,
          coreEndpoint(CORE_PAGE_PATHS.settingsSources),
        ),
        ...(permissions.some(isAdminPermission)
          ? [open('admin', core, 'shield-check', words.admin, coreEndpoint(CORE_PAGE_PATHS.admin))]
          : []),
        ...PAGE_COMMANDS.map(
          (command): BarCommand => ({
            id: `${CORE_SETTINGS_APP_ID}:${command.action}`,
            app: core,
            icon: command.icon,
            ...words[command.words],
            run: { kind: 'core', action: command.action },
          }),
        ),
      ];
    },
  };
}

export type CommandService = ReturnType<typeof createCommandService>;
