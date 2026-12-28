import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import type { RouteObject } from 'react-router';
import { BarPage } from './shared/bar/bar.page';
import { BarGate } from './shared/bar/bar-gate';
import { SignedInPage } from './shared/bar/signed-in.page';
import { ErrorPage } from './shared/pages/error.page';
import { CoreLocaleRoute } from './shared/session/core-locale-route';

/*
 * The bar apps frame: a bundle of its own, which routes nothing else. It reaches neither sign-in
 * nor the settings.
 */
export const barRoutes: RouteObject[] = [
  {
    Component: CoreLocaleRoute,
    ErrorBoundary: ErrorPage,
    children: [
      {
        Component: BarGate,
        children: [{ path: CORE_PAGE_PATHS.bar, Component: BarPage }],
      },
      { path: CORE_PAGE_PATHS.barSignedIn, Component: SignedInPage },
    ],
  },
];
