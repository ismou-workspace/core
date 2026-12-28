import { createSettingsHandler, type SettingsDefinition } from '@ismou-workspace/app-server';
import { CORE_BRAND_ICON_PATHS, CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { type AccountPageOptions, accountPage } from './pages/account.settings';
import { type AppPageOptions, appPage } from './pages/app.settings';
import { type AppsPageOptions, appsPage } from './pages/apps.settings';
import { type BackupPageOptions, backupPage } from './pages/backup.settings';
import { type DevicesPageOptions, devicesPage } from './pages/devices.settings';
import { type PeoplePageOptions, peoplePage } from './pages/people.settings';
import { type Asking, forbidden, rightsOf } from './pages/settings-kit';
import { type StoragePageOptions, storagePage } from './pages/storage.settings';
import type { BuiltInSettings } from './settings.service';

export type CoreSettingsOptions = AccountPageOptions &
  DevicesPageOptions &
  StoragePageOptions &
  BackupPageOptions &
  PeoplePageOptions &
  AppsPageOptions &
  AppPageOptions & { coreUrl: string; logger: Logger };

const SUMMARY = {
  en: (accounts: number, pending: number) =>
    `${accounts === 1 ? '1 account' : `${accounts} accounts`}, ${pending === 1 ? '1 pending invitation' : `${pending} pending invitations`}`,
  fr: (accounts: number, pending: number) =>
    `${accounts === 1 ? '1 compte' : `${accounts} comptes`}, ${pending === 1 ? '1 invitation en attente' : `${pending} invitations en attente`}`,
};

const pendingInvitations = ({ signUpService }: Pick<PeoplePageOptions, 'signUpService'>) =>
  signUpService.list().invitations.filter(({ state }) => state === 'pending').length;

/** The definitions of the core's own settings, drawn for who asks. */
function definitionsOf(
  options: CoreSettingsOptions,
  asking: Asking,
): { account: SettingsDefinition; administration: SettingsDefinition } {
  const account = accountPage(options, asking);
  const devices = devicesPage(options, asking);
  const storage = storagePage(options, asking);
  const backup = backupPage(options, asking);
  const people = peoplePage(options, asking);
  const apps = appsPage(options, asking);
  const app = appPage(options, asking);
  const accounts = rightsOf(asking, 'admin:accounts:read', 'admin:accounts:write');
  const applications = rightsOf(asking, 'admin:apps:read', 'admin:apps:write');

  return {
    account: {
      overview: ({ locale }) => ({
        summary: options.accountService.getWithPermissions(asking.current.account.id).account.email,
        entries: [
          ...account.entries(locale),
          ...devices.entries(locale),
          ...storage.entries(locale),
        ],
      }),
      pages: { main: account.page, devices: devices.page, storage: storage.page },
      actions: { ...account.actions, ...devices.actions, ...storage.actions },
    },
    administration: {
      overview: ({ locale }) => {
        if (!accounts.reads && !applications.reads) throw forbidden();
        return {
          summary: accounts.reads
            ? SUMMARY[locale](options.accountService.list().length, pendingInvitations(options))
            : '',
          entries: [
            ...(accounts.reads ? people.entries(locale) : []),
            ...(applications.reads ? apps.entries(locale) : []),
            ...(applications.writes ? backup.entries(locale) : []),
          ],
        };
      },
      pages: { people: people.page, apps: apps.page, app: app.page, backup: backup.page },
      actions: { ...people.actions, ...apps.actions, ...app.actions, ...backup.actions },
    },
  };
}

/** The core's own settings, answered in process by the same handler as an app's. */
export function createCoreSettings(options: CoreSettingsOptions): BuiltInSettings {
  return {
    id: CORE_SETTINGS_APP_ID,
    name: 'Ismou',
    iconUrl: new URL(CORE_BRAND_ICON_PATHS.settings, options.coreUrl).href,
    tint: null,
    place: 'apps',
    scopes: ['account', 'administration'],
    last: true,
    handler: (asking) =>
      createSettingsHandler(definitionsOf(options, asking), { logger: options.logger }),
  };
}
