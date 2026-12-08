import { hasPermissions, type Permission } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import type { BrowserSessionService } from './browser-session.service';
import type { CoreCookies } from './core.cookies';

/** Hono environment of routes guarded by `requirePermissions`. */
export interface RequirePermissionsEnv {
  Variables: {
    current: AccountWithPermissions;
    /** Token of the browser session that authenticated the request. */
    sessionToken: string;
  };
}

export interface RequirePermissionsOptions {
  cookies: CoreCookies;
  browserSessions: BrowserSessionService;
  accountService: AccountService;
}

export function createRequirePermissions({
  cookies,
  browserSessions,
  accountService,
}: RequirePermissionsOptions) {
  /** Requires a signed-in account holding every `required` permission (none: any account). */
  return (...required: Permission[]) =>
    createMiddleware<RequirePermissionsEnv>(async (context, next) => {
      const token = cookies.session.read(context);
      const accountId = token ? browserSessions.findAccountId(token) : undefined;
      const current = accountId ? accountService.findWithPermissions(accountId) : undefined;
      if (!token || !current) throw new HTTPException(401, { message: 'Sign in required.' });
      if (!hasPermissions(current.permissions, required)) {
        throw new HTTPException(403, { message: `Missing permission: ${required.join(', ')}.` });
      }
      context.set('current', current);
      context.set('sessionToken', token);
      await next();
    });
}

export type RequirePermissions = ReturnType<typeof createRequirePermissions>;
