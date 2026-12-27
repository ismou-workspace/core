import { CORE_BRAND_ICON_PATHS } from '@ismou-workspace/core-contracts';
import { createSvgImageRoutes } from '@ismou-workspace/server-kit';
import { appFaviconSvg } from '@ismou-workspace/ui/brand';
import { Hono } from 'hono';

/** Where the core serves the icons of its interfaces; other origins may display them. */
export const BRAND_ICONS_PREFIX = '/brand/';

/** Rendered once: the marks only change with a new build. */
const ICONS: Readonly<Record<string, string>> = {
  [CORE_BRAND_ICON_PATHS.artemis]: appFaviconSvg('artemis'),
  [CORE_BRAND_ICON_PATHS.account]: appFaviconSvg('account'),
  [CORE_BRAND_ICON_PATHS.admin]: appFaviconSvg('admin'),
};

/**
 * Icons of the core's interfaces (Artemis, Account, Admin), shown by every app switcher: revalidated on
 * each use, so a release's redrawn marks show at once.
 */
export function createBrandRoutes() {
  const routes = new Hono();
  for (const [path, svg] of Object.entries(ICONS)) {
    routes.route('/', createSvgImageRoutes({ path, find: () => svg }));
  }
  return routes;
}
