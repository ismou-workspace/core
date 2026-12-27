import type { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ArtemisPlatform } from '../artemis/platform';
import type { RequireAccount } from '../sessions/require-account.middleware';
import type { ArtemisScope } from './artemis-scope';

/**
 * Who may call Artemis: an account signed in on the core, or through a native client it allowed
 * to (`artemis:use`). Never an app's server, nor an entity grant.
 */
export function createArtemisGuards({
  requireAccount,
  scope,
}: {
  requireAccount: RequireAccount;
  scope: ArtemisScope;
}): Pick<ArtemisPlatform, 'requirePermissions' | 'requireAdministrator'> {
  const authenticate = requireAccount();

  // The account guard sets `current` and `caller`; Artemis's routes read their own `current`.
  const guard = (administration: boolean) => (context: Context, next: Next) =>
    authenticate(context as never, async () => {
      const { appId, permissions } = context.get('caller');
      if (appId !== null && !permissions.includes('artemis:use')) {
        throw new HTTPException(403, { message: 'Missing permission: artemis:use.' });
      }
      const current = context.get('current');
      // Administration is never granted to a device: the core's pages alone.
      const administrator = appId === null && current.permissions.includes('admin:apps:write');
      if (administration && !administrator) {
        throw new HTTPException(403, { message: 'Only administrators of the apps may do this.' });
      }
      context.set('current', { account: current.account, permissions: scope(), administrator });
      context.set('appSession', { accountId: current.account.id });
      await next();
    });

  return { requirePermissions: () => guard(false), requireAdministrator: guard(true) };
}
