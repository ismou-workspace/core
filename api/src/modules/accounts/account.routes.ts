import { AvatarImageQuerySchema, CORE_API_PATHS } from '@ismou-workspace/contracts';
import {
  type AccountList,
  type AccountWithPermissions,
  CORE_WEB_API_PATHS,
  PermissionsUpdateSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { AccountService } from './account.service';
import type { AvatarImages } from './avatar-images';

export interface AccountRoutesOptions {
  accountService: AccountService;
  avatarImages: AvatarImages;
  requirePermissions: RequirePermissions;
}

/** A changed avatar shows within this long. */
const AVATAR_IMAGE_MAX_AGE_SECONDS = 300;

export function createAccountRoutes({
  accountService,
  avatarImages,
  requirePermissions,
}: AccountRoutesOptions) {
  return new Hono()
    .get(
      CORE_API_PATHS.accountAvatarImage,
      validate('query', AvatarImageQuerySchema),
      async (context) => {
        const { size } = context.req.valid('query');
        const png = await avatarImages.png(context.req.param('accountId'), size);
        return context.body(png, 200, {
          'content-type': 'image/png',
          'cache-control': `public, max-age=${AVATAR_IMAGE_MAX_AGE_SECONDS}`,
        });
      },
    )
    .get(CORE_WEB_API_PATHS.accounts, requirePermissions('admin:accounts:read'), (context) =>
      context.json({ accounts: accountService.list() } satisfies AccountList),
    )
    .put(
      CORE_WEB_API_PATHS.accountPermissions,
      requirePermissions('admin:accounts:write'),
      validate('json', PermissionsUpdateSchema),
      (context) => {
        const { permissions } = context.req.valid('json');
        const updated = accountService.updatePermissions(
          context.req.param('accountId'),
          permissions,
          context.get('current').account.id,
        );
        return context.json(updated satisfies AccountWithPermissions);
      },
    );
}
