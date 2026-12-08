import { FullPageMessage } from '@ismou-workspace/ui';
import { Navigate, type RouteObject } from 'react-router';
import { CORE_WEB_PATHS } from './app.paths';
import { ErrorPage } from './shared/pages/error.page';
import { CoreLocale, CoreLocaleRoute } from './shared/session/core-locale-route';
import { SessionGate } from './shared/session/session-gate';
import { useMessages } from './translations';

/*
 * The core web client hosts two interfaces, Account and Admin, plus the sign-in pages. Each is
 * loaded on demand (route-level code splitting): opening Account never downloads Admin.
 */

function LoadingMessage() {
  const t = useMessages();
  return <FullPageMessage loading title={t.common.loading} />;
}

/** Rendered in place of the root route, so outside `CoreLocaleRoute`. */
function Loading() {
  return (
    <CoreLocale>
      <LoadingMessage />
    </CoreLocale>
  );
}

export const appRoutes: RouteObject[] = [
  {
    Component: CoreLocaleRoute,
    ErrorBoundary: ErrorPage,
    HydrateFallback: Loading,
    children: [
      {
        path: CORE_WEB_PATHS.signIn,
        lazy: async () => ({
          Component: (await import('./sign-in/pages/sign-in.page')).SignInPage,
        }),
      },
      {
        path: CORE_WEB_PATHS.register,
        lazy: async () => ({
          Component: (await import('./sign-in/pages/register.page')).RegisterPage,
        }),
      },
      {
        path: CORE_WEB_PATHS.consent,
        lazy: async () => ({
          Component: (await import('./sign-in/pages/consent.page')).ConsentPage,
        }),
      },
      {
        Component: SessionGate,
        children: [
          {
            path: CORE_WEB_PATHS.home,
            element: <Navigate replace to={CORE_WEB_PATHS.profile} />,
          },
          {
            path: CORE_WEB_PATHS.profile,
            lazy: async () => ({
              Component: (await import('./account/features/layout/account-layout')).AccountLayout,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('./account/pages/profile.page')).ProfilePage,
                }),
              },
              {
                path: CORE_WEB_PATHS.security,
                lazy: async () => ({
                  Component: (await import('./account/pages/security.page')).SecurityPage,
                }),
              },
              {
                path: CORE_WEB_PATHS.appearance,
                lazy: async () => ({
                  Component: (await import('./account/pages/appearance.page')).AppearancePage,
                }),
              },
              {
                path: CORE_WEB_PATHS.accountDeletion,
                lazy: async () => ({
                  Component: (await import('./account/pages/delete-account.page'))
                    .DeleteAccountPage,
                }),
              },
            ],
          },
          {
            path: CORE_WEB_PATHS.admin,
            lazy: async () => ({
              Component: (await import('./admin/features/layout/admin-layout')).AdminLayout,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('./admin/pages/admin-home.page')).AdminHomePage,
                }),
              },
              {
                path: CORE_WEB_PATHS.settings,
                lazy: async () => ({
                  Component: (await import('./admin/pages/sign-up-settings.page'))
                    .SignUpSettingsPage,
                }),
              },
              {
                path: CORE_WEB_PATHS.appSettings,
                lazy: async () => ({
                  Component: (await import('./admin/pages/app-settings.page')).AppSettingsPage,
                }),
              },
              {
                path: CORE_WEB_PATHS.accounts,
                lazy: async () => ({
                  Component: (await import('./admin/pages/accounts.page')).AccountsPage,
                }),
              },
              {
                path: CORE_WEB_PATHS.apps,
                lazy: async () => ({
                  Component: (await import('./admin/pages/apps.page')).AppsPage,
                }),
              },
              {
                path: CORE_WEB_PATHS.marketplace,
                lazy: async () => ({
                  Component: (await import('./admin/pages/marketplace.page')).MarketplacePage,
                }),
              },
              {
                path: CORE_WEB_PATHS.logs,
                lazy: async () => ({
                  Component: (await import('./admin/pages/logs.page')).LogsPage,
                }),
              },
            ],
          },
        ],
      },
    ],
  },
];
