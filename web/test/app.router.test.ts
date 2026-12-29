import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchRoutes, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CORE_WEB_PATHS } from '../src/app.paths';
import { appRoutes } from '../src/app.router';

/** An address of the pattern: its parameters filled. */
const addressOf = (pattern: string) => pattern.replace(/:\w+/g, 'x');

/** The page an address opens, by its component's name. */
async function pageOf(path: string) {
  const route: RouteObject | undefined = matchRoutes(appRoutes, path)?.at(-1)?.route;
  if (typeof route?.lazy !== 'function') return undefined;
  return (await route.lazy()).Component?.name;
}

const PAGES: Record<Exclude<keyof typeof CORE_WEB_PATHS, 'bar' | 'barSignedIn'>, string> = {
  home: 'ArtemisPage',
  signIn: 'SignInPage',
  register: 'RegisterPage',
  passwordReset: 'PasswordResetPage',
  consent: 'ConsentPage',
  setupArtemis: 'SetupArtemisPage',
  setupApps: 'SetupAppsPage',
  settings: 'AccountPage',
  settingsPage: 'AccountPage',
  settingsApps: 'AppsPage',
  settingsApp: 'AppSettingsPage',
  settingsAppPage: 'AppSettingsPage',
  settingsSources: 'SourcesPage',
  settingsStorage: 'StoragePage',
  settingsSource: 'AppSettingsPage',
  settingsSourcePage: 'AppSettingsPage',
  admin: 'AdminPage',
  adminPeople: 'AdminSettingsPage',
  adminApps: 'AdminAppsPage',
  adminApp: 'AdminAppPage',
  adminStore: 'StorePage',
  adminIsmou: 'IsmouPage',
  adminBackup: 'AdminSettingsPage',
  adminActivity: 'ActivityPage',
  adminService: 'AdminSettingsPage',
  adminServicePage: 'AdminSettingsPage',
};

describe('the routes', () => {
  it.each(Object.entries(PAGES))('%s opens its page', async (key, page) => {
    expect(await pageOf(addressOf(CORE_WEB_PATHS[key as keyof typeof PAGES]))).toBe(page);
  });

  it('keeps the bar out of the client: only the not-found page takes its address', () => {
    expect(matchRoutes(appRoutes, CORE_WEB_PATHS.bar)?.at(-1)?.route.path).toBe('*');
  });
});

const SRC = join(import.meta.dirname, '../src');
const INTERFACES = ['artemis', 'settings', 'sign-in', 'shared/bar'];

const filesOf = (folder: string): string[] => {
  try {
    return readdirSync(join(SRC, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name));
  } catch {
    return [];
  }
};

describe('the interfaces', () => {
  it.each(INTERFACES)('%s imports no other one', (from) => {
    const others = INTERFACES.filter((other) => other !== from).map(
      (other) => `/${other.split('/').at(-1)}/`,
    );
    const offending = filesOf(from).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/from '(\.[^']*)'/g)]
        .map(([, path = '']) => path)
        .filter((path) => path.startsWith('..') && others.some((other) => path.includes(other)))
        .map((path) => `${file}: ${path}`),
    );
    expect(offending).toEqual([]);
  });
});
