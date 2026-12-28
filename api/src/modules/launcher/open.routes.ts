import {
  APP_PROTOCOL_PATHS,
  appEndpointWith,
  CLOSED_SCHEMES,
  CORE_PROTOCOL_PATHS,
  RETURN_TO_PARAM,
} from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS, CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppService } from '../apps/app.service';

export interface OpenRoutesOptions {
  coreUrl: string;
  appService: Pick<AppService, 'list' | 'find'>;
}

const QuerySchema = z.object({ url: z.string().min(1).max(8_000) });

/** The scheme of an address an app may open; a 400 for any other. */
function schemeOf(address: string): string {
  const scheme = URL.canParse(address) ? new URL(address).protocol.slice(0, -1) : undefined;
  if (!scheme || (CLOSED_SCHEMES as readonly string[]).includes(scheme)) {
    throw new HTTPException(400, { message: 'No app opens this address.' });
  }
  return scheme;
}

/**
 * GET `?url=`: sends the browser to the first app opening the address's scheme (`mailto:`), with
 * the whole address; without one, to the apps in Settings. The core reads the scheme only.
 *
 * And GET `CORE_WEB_API_PATHS.appSignIn`: sends the browser to an app's sign-in. Nothing is
 * granted here: the app asks, and the account answers on the consent screen.
 */
export function createOpenRoutes({ coreUrl, appService }: OpenRoutesOptions) {
  return new Hono()
    .get(CORE_PROTOCOL_PATHS.open, validate('query', QuerySchema), (context) => {
      const { url } = context.req.valid('query');
      const scheme = schemeOf(url);
      context.header('Cache-Control', 'no-store');
      const app = appService.list().find(({ opens }) => Object.hasOwn(opens, scheme));
      const path = app?.opens[scheme];
      if (app && path) return context.redirect(appEndpointWith(app.url, path, 'url', url), 302);
      const none = new URL(CORE_PAGE_PATHS.settingsApps, coreUrl);
      none.searchParams.set('unopened', scheme);
      return context.redirect(none.toString(), 302);
    })
    .get(CORE_WEB_API_PATHS.appSignIn, (context) => {
      const registered = appService.find(context.req.param('appId'));
      if (!registered) throw new HTTPException(404, { message: 'App not found.' });
      const { url } = registered.app;
      return context.redirect(
        appEndpointWith(url, APP_PROTOCOL_PATHS.signIn, RETURN_TO_PARAM, '/'),
        302,
      );
    });
}
