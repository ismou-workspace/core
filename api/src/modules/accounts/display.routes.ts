import {
  type AccountPreferences,
  CORE_API_PATHS,
  DisplayPreferencesPatchSchema,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequireAccount } from '../sessions/require-account.middleware';
import type { AccountService } from './account.service';

export interface DisplayRoutesOptions {
  accountService: Pick<AccountService, 'updatePreferences'>;
  requireAccount: RequireAccount;
}

/** PATCH: what an app's Display menu may change of the account's preferences. */
export function createDisplayRoutes({ accountService, requireAccount }: DisplayRoutesOptions) {
  return new Hono().patch(
    CORE_API_PATHS.displayPreferences,
    requireAccount(),
    validate('json', DisplayPreferencesPatchSchema),
    (context) => {
      const preferences = accountService.updatePreferences(
        context.get('current').account.id,
        context.req.valid('json'),
      );
      context.header('Cache-Control', 'no-store');
      return context.json(preferences satisfies AccountPreferences);
    },
  );
}
