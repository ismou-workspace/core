import {
  type DelegablePermission,
  type EntityGrantTarget,
  hasPermissions,
  type Permission,
} from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import { type AccessTokenService, readBearerToken } from '../oidc/access-token.service';
import type { BrowserSessionService } from './browser-session.service';
import type { CoreCookies } from './core.cookies';

/** Hono environment of routes guarded by `requireAccount`. */
export interface RequireAccountEnv {
  Variables: {
    /** The account and every permission it holds, whatever the token was granted. */
    current: AccountWithPermissions;
    /** Who acts for it, and with which of its permissions. */
    caller: Caller;
  };
}

export interface RequireAccountOptions {
  cookies: CoreCookies;
  browserSessions: BrowserSessionService;
  accessTokens: AccessTokenService;
  accountService: AccountService;
}

/** Who calls on behalf of the account. */
export interface Caller {
  /** The app whose server calls with the account's token; `null` for the core web client. */
  appId: string | null;
  /** What the caller may use: the account's permissions, within the token's scope for an app. */
  permissions: Permission[];
  /** An entity grant's entity: the only one the caller reaches (`null` for any other token). */
  entity: EntityGrantTarget | null;
}

interface Credentials {
  accountId: string;
  appId: string | null;
  /** The scope of an access token: an app only uses what the account granted to it. */
  scope?: Permission[];
  entity?: EntityGrantTarget;
}

/**
 * Requires an account, signed in either on the core (browser session cookie) or in an enrolled
 * app (`Authorization: Bearer` with an access token the core issued to it), holding every
 * `required` permission; an app must also have been granted them. For the few routes apps'
 * servers call on behalf of their account. An entity grant reaches one entity only: the
 * entities broker accepts it (`requireAccount.orEntityGrant`), every other route refuses it.
 */
export function createRequireAccount({
  cookies,
  browserSessions,
  accessTokens,
  accountService,
}: RequireAccountOptions) {
  async function findCredentials(context: Context): Promise<Credentials | undefined> {
    const bearer = readBearerToken(context.req.header('Authorization'));
    if (bearer) {
      const grant = await accessTokens.findAccountToken(bearer);
      return (
        grant && {
          accountId: grant.accountId,
          appId: grant.appId,
          scope: grant.permissions,
          entity: grant.entity,
        }
      );
    }
    const token = cookies.session.read(context);
    const accountId = token ? browserSessions.findAccountId(token) : undefined;
    return accountId ? { accountId, appId: null } : undefined;
  }

  const guard =
    (acceptsEntityGrant: boolean) =>
    (...required: DelegablePermission[]) =>
      createMiddleware<RequireAccountEnv>(async (context, next) => {
        const credentials = await findCredentials(context);
        const current = credentials
          ? accountService.findWithPermissions(credentials.accountId)
          : undefined;
        if (!credentials || !current) {
          throw new HTTPException(401, { message: 'Sign in required.' });
        }
        if (credentials.entity && !acceptsEntityGrant) {
          throw new HTTPException(403, { message: 'An entity grant reaches its entity only.' });
        }
        const permissions = credentials.scope
          ? credentials.scope.filter((permission) => holdsPermission(current, permission))
          : current.permissions;
        if (!hasPermissions(permissions, required)) {
          throw new HTTPException(403, { message: `Missing permission: ${required.join(', ')}.` });
        }
        context.set('current', current);
        context.set('caller', {
          appId: credentials.appId,
          permissions,
          entity: credentials.entity ?? null,
        });
        await next();
      });

  return Object.assign(guard(false), {
    /** The same, accepting an entity grant too: the caller's `entity` limits it to one entity. */
    orEntityGrant: guard(true),
  });
}

export type RequireAccount = ReturnType<typeof createRequireAccount>;
