import { fillPath } from '@ismou-workspace/contracts';
import {
  AccountListSchema,
  AccountWithPermissionsSchema,
  CORE_WEB_API_PATHS,
  type PermissionsUpdate,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchAccounts(signal?: AbortSignal) {
  return fetchJson(CORE_WEB_API_PATHS.accounts, AccountListSchema, { signal });
}

export function updateAccountPermissions(accountId: string, update: PermissionsUpdate) {
  return fetchJson(
    fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId }),
    AccountWithPermissionsSchema,
    { method: 'PUT', body: update },
  );
}
