import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { type AccessTokenService, readBearerToken } from '../oidc/access-token.service';
import type { AppService } from './app.service';

/** Hono environment of routes guarded by `requireApp`. */
export interface RequireAppEnv {
  Variables: {
    /** The enrolled app whose server sent the request. */
    app: EnrolledApp;
  };
}

export interface RequireAppOptions {
  appService: Pick<AppService, 'find'>;
  accessTokens: Pick<AccessTokenService, 'findAppToken'>;
}

/**
 * Requires an enrolled app's server, acting as itself: `Authorization: Bearer` with a
 * `client_credentials` access token the core issued to it.
 */
export function createRequireApp({ appService, accessTokens }: RequireAppOptions) {
  return createMiddleware<RequireAppEnv>(async (context, next) => {
    const token = readBearerToken(context.req.header('Authorization'));
    const appId = token ? await accessTokens.findAppToken(token) : undefined;
    const registered = appId ? appService.find(appId) : undefined;
    if (!registered) throw new HTTPException(401, { message: 'App authentication required.' });
    context.set('app', registered.app);
    await next();
  });
}

export type RequireApp = ReturnType<typeof createRequireApp>;
