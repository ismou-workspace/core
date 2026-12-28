import { APP_PROTOCOL_PATHS, appEndpoint } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import {
  SVG_IMAGE_CACHE_CONTROL,
  SVG_IMAGE_CONTENT_SECURITY_POLICY,
} from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppRepository } from './app.repository';
import type { AppIconRepository } from './app-icon.repository';
import { APP_ICON_VERSION_PARAM } from './app-icon.service';

/** Asked for with the version the core hands out: that address never changes contents. */
const VERSIONED_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** Opened as a document, nothing in the icon may run, load, nor act as a page. */
const ICON_CONTENT_SECURITY_POLICY = `${SVG_IMAGE_CONTENT_SECURITY_POLICY}; sandbox`;

export interface AppIconRoutesOptions {
  apps: Pick<AppRepository, 'find'>;
  icons: Pick<AppIconRepository, 'find'>;
}

/**
 * The core's copy of each enrolled app's icon: public, shown by every app switcher (its
 * cross-origin header is set by `createCoreApp`), even while the app is stopped or updating.
 */
export function createAppIconRoutes({ apps, icons }: AppIconRoutesOptions) {
  return new Hono().get(CORE_WEB_API_PATHS.appIcon, (context) => {
    const appId = context.req.param('appId');
    const registered = apps.find(appId);
    if (!registered) throw new HTTPException(404, { message: 'App not found.' });
    const icon = icons.find(appId);
    if (!icon) return context.redirect(appEndpoint(registered.app.url, APP_PROTOCOL_PATHS.icon));
    const headers = {
      etag: `"${icon.version}"`,
      'cache-control':
        context.req.query(APP_ICON_VERSION_PARAM) === icon.version
          ? VERSIONED_CACHE_CONTROL
          : SVG_IMAGE_CACHE_CONTROL,
      'content-security-policy': ICON_CONTENT_SECURITY_POLICY,
      'x-content-type-options': 'nosniff',
    };
    const known = context.req.header('if-none-match') ?? '';
    if (known.split(',').some((tag) => tag.trim().replace(/^W\//, '') === headers.etag)) {
      return context.body(null, 304, headers);
    }
    return context.body(new Uint8Array(icon.content), 200, {
      ...headers,
      'content-type': icon.contentType,
    });
  });
}
