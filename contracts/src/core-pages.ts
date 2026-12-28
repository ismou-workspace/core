/* The addresses of the core's own pages. */

export const CORE_PAGE_PATHS = {
  /** Artemis. */
  home: '/',
  /** The bar: framed over an app, the only page other origins may frame. */
  bar: '/bar',
  barSignedIn: '/bar/signed-in',
  /** With `RETURN_TO_PARAM`. */
  signIn: '/sign-in',
  /** With `INVITATION_PARAM`. */
  register: '/register',
  /** The token in the fragment: a browser never sends it to a server. */
  passwordReset: '/password-reset',
  /** `:uid`: the interaction. */
  consent: '/consent/:uid',
  setupArtemis: '/setup/artemis',
  setupApps: '/setup/apps',
  settings: '/settings',
  settingsPage: '/settings/account/:page',
  settingsApps: '/settings/apps',
  settingsApp: '/settings/apps/:appId',
  settingsAppPage: '/settings/apps/:appId/:page',
  settingsSources: '/settings/sources',
  settingsStorage: '/settings/sources/storage',
  settingsSource: '/settings/sources/:appId',
  settingsSourcePage: '/settings/sources/:appId/:page',
  admin: '/settings/admin',
  adminPeople: '/settings/admin/people',
  /** `?enroll=<app url>`. */
  adminApps: '/settings/admin/apps',
  /** `?review`: the pending update. */
  adminApp: '/settings/admin/apps/:appId',
  adminStore: '/settings/admin/store',
  adminIsmou: '/settings/admin/ismou',
  adminBackup: '/settings/admin/backup',
  adminActivity: '/settings/admin/activity',
  adminService: '/settings/admin/services/:appId',
  adminServicePage: '/settings/admin/services/:appId/:page',
} as const;

/** The app id the core answers its own settings under. */
export const CORE_SETTINGS_APP_ID = 'core';
