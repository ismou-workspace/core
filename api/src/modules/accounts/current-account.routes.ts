import { type AccountPreferences, AvatarRegenerationSchema } from '@ismou-workspace/contracts';
import {
  AccountDeletionSchema,
  AccountPreferencesUpdateSchema,
  AccountUpdateSchema,
  type AccountWithPermissions,
  CORE_WEB_API_PATHS,
  PasswordChangeSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { CoreCookies } from '../sessions/core.cookies';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import { limitUploadSize, UploadedFileSchema } from '../storage/upload.middleware';
import type { AccountService } from './account.service';

const AvatarUploadFormSchema = z.object({ file: UploadedFileSchema });

export interface CurrentAccountRoutesOptions {
  accountService: AccountService;
  requirePermissions: RequirePermissions;
  cookies: CoreCookies;
}

/** The signed-in account managing itself, from the core web client (browser session only). */
export function createCurrentAccountRoutes({
  accountService,
  requirePermissions,
  cookies,
}: CurrentAccountRoutesOptions) {
  return new Hono()
    .patch(
      CORE_WEB_API_PATHS.currentAccount,
      requirePermissions(),
      validate('json', AccountUpdateSchema),
      (context) => {
        const { account } = context.get('current');
        const updated = accountService.updateProfile(account.id, context.req.valid('json'));
        return context.json(updated satisfies AccountWithPermissions);
      },
    )

    .patch(
      CORE_WEB_API_PATHS.currentAccountPreferences,
      requirePermissions(),
      validate('json', AccountPreferencesUpdateSchema),
      (context) => {
        const { account } = context.get('current');
        const preferences = accountService.updatePreferences(account.id, context.req.valid('json'));
        return context.json(preferences satisfies AccountPreferences);
      },
    )

    .put(
      CORE_WEB_API_PATHS.currentAccountPassword,
      requirePermissions(),
      validate('json', PasswordChangeSchema),
      async (context) => {
        const { account } = context.get('current');
        await accountService.changePassword(
          account.id,
          context.req.valid('json'),
          context.get('sessionToken'),
        );
        return context.body(null, 204);
      },
    )

    .put(
      CORE_WEB_API_PATHS.currentAccountAvatarPhoto,
      requirePermissions(),
      limitUploadSize,
      validate('form', AvatarUploadFormSchema),
      async (context) => {
        const { account } = context.get('current');
        const { file } = context.req.valid('form');
        const updated = await accountService.uploadAvatar(account.id, file);
        return context.json(updated satisfies AccountWithPermissions);
      },
    )

    .post(
      CORE_WEB_API_PATHS.currentAccountAvatarRegeneration,
      requirePermissions(),
      validate('json', AvatarRegenerationSchema),
      (context) => {
        const { account } = context.get('current');
        const { seed } = context.req.valid('json');
        const updated = accountService.regenerateAvatar(account.id, seed);
        return context.json(updated satisfies AccountWithPermissions);
      },
    )

    .delete(
      CORE_WEB_API_PATHS.currentAccount,
      requirePermissions(),
      validate('json', AccountDeletionSchema),
      async (context) => {
        const { account } = context.get('current');
        await accountService.delete(account.id, context.req.valid('json'));
        cookies.session.clear(context);
        return context.body(null, 204);
      },
    );
}
