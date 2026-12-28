import type { RouteObject } from 'react-router';
import { ARTEMIS_PATHS } from './app.paths';

const load = async () => ({
  Component: (await import('./pages/artemis.page')).ArtemisPage,
});

/**
 * Artemis's routes: one component for all of them, loaded on demand, so it stays on screen when
 * a new conversation gets its address.
 */
export const artemisRoutes: RouteObject[] = Object.values(ARTEMIS_PATHS).map((path) => ({
  path,
  lazy: load,
}));
