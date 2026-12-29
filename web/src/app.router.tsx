import { PageState } from '@ismou-workspace/ui';
import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { CORE_WEB_PATHS } from './app.paths';
import { artemisRoutes } from './artemis/artemis-root';
import { ErrorPage } from './shared/pages/error.page';
import { CoreLocale, CoreLocaleRoute } from './shared/session/core-locale-route';
import { SessionGate } from './shared/session/session-gate';

/*
 * The core web client hosts three interfaces, Artemis (its home), Settings and the sign-in pages,
 * none importing another. Each page is loaded on demand.
 */

/** A page loaded on demand: its module's export `name`. */
function page<Module extends Record<Name, ComponentType>, Name extends string>(
  path: string,
  load: () => Promise<Module>,
  name: Name,
): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] }) };
}

/** Rendered in place of the root route, so outside `CoreLocaleRoute`. */
function Loading() {
  return (
    <CoreLocale>
      <PageState state="loading" />
    </CoreLocale>
  );
}

export const appRoutes: RouteObject[] = [
  {
    Component: CoreLocaleRoute,
    ErrorBoundary: ErrorPage,
    HydrateFallback: Loading,
    children: [
      page(CORE_WEB_PATHS.signIn, () => import('./sign-in/pages/sign-in.page'), 'SignInPage'),
      page(CORE_WEB_PATHS.register, () => import('./sign-in/pages/register.page'), 'RegisterPage'),
      page(
        CORE_WEB_PATHS.passwordReset,
        () => import('./sign-in/pages/password-reset.page'),
        'PasswordResetPage',
      ),
      page(CORE_WEB_PATHS.consent, () => import('./sign-in/pages/consent.page'), 'ConsentPage'),
      {
        Component: SessionGate,
        children: [
          ...artemisRoutes,
          page(
            CORE_WEB_PATHS.setupArtemis,
            () => import('./sign-in/pages/setup-artemis.page'),
            'SetupArtemisPage',
          ),
          page(
            CORE_WEB_PATHS.setupApps,
            () => import('./sign-in/pages/setup-apps.page'),
            'SetupAppsPage',
          ),
          {
            lazy: async () => ({
              Component: (await import('./settings/features/layout/settings-layout'))
                .SettingsLayout,
            }),
            children: [
              page(
                CORE_WEB_PATHS.settings,
                () => import('./settings/pages/account.page'),
                'AccountPage',
              ),
              page(
                CORE_WEB_PATHS.settingsPage,
                () => import('./settings/pages/account.page'),
                'AccountPage',
              ),
              page(
                CORE_WEB_PATHS.settingsApps,
                () => import('./settings/pages/apps.page'),
                'AppsPage',
              ),
              page(
                CORE_WEB_PATHS.settingsApp,
                () => import('./settings/pages/app-settings.page'),
                'AppSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.settingsAppPage,
                () => import('./settings/pages/app-settings.page'),
                'AppSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.settingsSources,
                () => import('./settings/pages/sources.page'),
                'SourcesPage',
              ),
              page(
                CORE_WEB_PATHS.settingsStorage,
                () => import('./settings/pages/storage.page'),
                'StoragePage',
              ),
              page(
                CORE_WEB_PATHS.settingsSource,
                () => import('./settings/pages/app-settings.page'),
                'AppSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.settingsSourcePage,
                () => import('./settings/pages/app-settings.page'),
                'AppSettingsPage',
              ),
              page(CORE_WEB_PATHS.admin, () => import('./settings/pages/admin.page'), 'AdminPage'),
              page(
                CORE_WEB_PATHS.adminPeople,
                () => import('./settings/pages/admin-settings.page'),
                'AdminSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.adminBackup,
                () => import('./settings/pages/admin-settings.page'),
                'AdminSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.adminService,
                () => import('./settings/pages/admin-settings.page'),
                'AdminSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.adminServicePage,
                () => import('./settings/pages/admin-settings.page'),
                'AdminSettingsPage',
              ),
              page(
                CORE_WEB_PATHS.adminApps,
                () => import('./settings/pages/admin-apps.page'),
                'AdminAppsPage',
              ),
              page(
                CORE_WEB_PATHS.adminApp,
                () => import('./settings/pages/admin-app.page'),
                'AdminAppPage',
              ),
              page(
                CORE_WEB_PATHS.adminStore,
                () => import('./settings/pages/store.page'),
                'StorePage',
              ),
              page(
                CORE_WEB_PATHS.adminIsmou,
                () => import('./settings/pages/ismou.page'),
                'IsmouPage',
              ),
              page(
                CORE_WEB_PATHS.adminActivity,
                () => import('./settings/pages/activity.page'),
                'ActivityPage',
              ),
            ],
          },
          // Any other address, signed in: the frame stays, with the bar.
          page('*', () => import('./shared/pages/page-not-found.page'), 'PageNotFoundPage'),
        ],
      },
    ],
  },
];
