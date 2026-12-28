import {
  type AccountClaims,
  type AccountPreferences,
  APP_ADMINISTRATOR_CLAIM,
} from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';

/** The claims identifying an account, as its ID tokens carry them. */
export function accountClaimsOf(
  { account, permissions }: AccountWithPermissions,
  preferences: AccountPreferences | undefined,
): AccountClaims {
  return {
    sub: account.id,
    email: account.email,
    name: account.name,
    ...(account.avatar.kind === 'file'
      ? { picture: account.avatar.url }
      : { avatar_seed: account.avatar.seed }),
    locale: preferences?.locale,
    // Apps let administrators of the platform's apps configure them (their settings).
    [APP_ADMINISTRATOR_CLAIM]: permissions.includes('admin:apps:write'),
  };
}
