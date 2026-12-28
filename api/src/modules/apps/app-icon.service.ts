import { APP_PROTOCOL_PATHS, appEndpoint, fillPath } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { AppGateway } from './app.gateway';
import type { AppIconRepository } from './app-icon.repository';

/** Where the core serves an app's icon: `?v=` names its copy, cached for long. */
export const APP_ICON_VERSION_PARAM = 'v';

/**
 * The URL of an app's icon, wherever the core hands one out: the core's copy (`version`), shown
 * while the app is stopped or updating, or the app's own until the core has one.
 */
export function appIconUrl(
  coreUrl: string,
  app: { id: string; url: string },
  version: string | null,
): string {
  if (version === null) return appEndpoint(app.url, APP_PROTOCOL_PATHS.icon);
  const url = new URL(fillPath(CORE_WEB_API_PATHS.appIcon, { appId: app.id }), coreUrl);
  url.searchParams.set(APP_ICON_VERSION_PARAM, version);
  return url.toString();
}

export interface AppIconServiceOptions {
  icons: Pick<AppIconRepository, 'save'>;
  appGateway: Pick<AppGateway, 'fetchIcon'>;
  /** Where an icon the core could not copy is logged. */
  logger: Logger;
}

/** The core's copies of the apps' icons. */
export function createAppIconService({ icons, appGateway, logger }: AppIconServiceOptions) {
  return {
    /**
     * Copies the icon the app at `appUrl` serves now. Never throws: on a failure (the app is
     * down, serves no image, or was revoked meanwhile), the previous copy stays.
     */
    async refresh(appId: string, appUrl: string): Promise<void> {
      try {
        const { bytes, contentType } = await appGateway.fetchIcon(appUrl);
        icons.save(appId, bytes, contentType);
      } catch (error) {
        logger.warn({ err: error, appId }, 'The icon of an app could not be copied');
      }
    },
  };
}

export type AppIconService = ReturnType<typeof createAppIconService>;
