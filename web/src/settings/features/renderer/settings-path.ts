import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { CORE_WEB_PATHS } from '../../../app.paths';
import type { SettingsTarget } from '../../api/settings.api';

export type SettingsPlace = 'apps' | 'sources';

const fill = (pattern: string, params: Record<string, string>) =>
  pattern.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));

/** The address of a page of these settings (`of`: what it is about). */
export function settingsPath(
  { appId, scope }: SettingsTarget,
  page: string,
  of?: string,
  place: SettingsPlace = 'apps',
): string {
  let path: string;
  if (appId === CORE_SETTINGS_APP_ID && scope === 'account') {
    if (page === 'main') path = CORE_WEB_PATHS.settings;
    else if (page === 'storage') path = CORE_WEB_PATHS.settingsStorage;
    else path = fill(CORE_WEB_PATHS.settingsPage, { page });
  } else if (appId === CORE_SETTINGS_APP_ID) {
    if (page === 'app' && of) return fill(CORE_WEB_PATHS.adminApp, { appId: of });
    path = `${CORE_WEB_PATHS.admin}/${encodeURIComponent(page === 'main' ? '' : page)}`;
  } else if (scope === 'administration') {
    path =
      page === 'main'
        ? fill(CORE_WEB_PATHS.adminService, { appId })
        : fill(CORE_WEB_PATHS.adminServicePage, { appId, page });
  } else {
    const [main, sub] =
      place === 'sources'
        ? [CORE_WEB_PATHS.settingsSource, CORE_WEB_PATHS.settingsSourcePage]
        : [CORE_WEB_PATHS.settingsApp, CORE_WEB_PATHS.settingsAppPage];
    path = fill(page === 'main' ? main : sub, { appId, page });
  }
  return of ? `${path}?${new URLSearchParams({ of })}` : path;
}

/** The page above one: what `Esc` and a page's back button go to. */
export function parentPath(pathname: string): string | undefined {
  if (pathname === CORE_WEB_PATHS.settings) return undefined;
  const parent = pathname.replace(/\/[^/]*$/, '');
  if (parent === `${CORE_WEB_PATHS.settings}/account`) return CORE_WEB_PATHS.settings;
  if (parent === `${CORE_WEB_PATHS.admin}/services`) return CORE_WEB_PATHS.admin;
  return parent || undefined;
}
