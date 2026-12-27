import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { type AppSessionState, isDelegablePermission } from '@ismou-workspace/contracts';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import { ARTEMIS_APP_ID, type ArtemisPlatform } from '../artemis/platform';

/**
 * The signed-in account as Artemis's clients read it (`AppSessionState`): a device's app has no
 * page of the core to take it from.
 */
export function createArtemisSessionRoutes({
  coreUrl,
  accountService,
  requirePermissions,
}: {
  coreUrl: string;
  accountService: Pick<AccountService, 'findPreferences'>;
  requirePermissions: ArtemisPlatform['requirePermissions'];
}) {
  return new Hono().get(ARTEMIS_API_PATHS.session, requirePermissions(), (context) => {
    const { account, permissions, administrator } = context.get('current');
    const preferences = accountService.findPreferences(account.id);
    if (!preferences) throw new HTTPException(401, { message: 'Sign in required.' });
    context.header('Cache-Control', 'no-store');
    return context.json({
      status: 'authenticated',
      appId: ARTEMIS_APP_ID,
      account,
      permissions: permissions.filter(isDelegablePermission),
      preferences,
      administrator,
      coreUrl,
    } satisfies AppSessionState);
  });
}
