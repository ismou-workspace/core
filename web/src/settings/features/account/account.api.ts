import {
  type AccountUpdate,
  type AccountWithPermissions,
  AccountWithPermissionsSchema,
  CORE_WEB_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

/** Changes the name or the email of the signed-in account → the account as it now is. */
export function updateAccount(update: AccountUpdate): Promise<AccountWithPermissions> {
  return fetchJson(CORE_WEB_API_PATHS.currentAccount, AccountWithPermissionsSchema, {
    method: 'PATCH',
    body: update,
  });
}

export function uploadPhoto(file: File): Promise<AccountWithPermissions> {
  const body = new FormData();
  body.set('file', file);
  return fetchJson(CORE_WEB_API_PATHS.currentAccountAvatarPhoto, AccountWithPermissionsSchema, {
    method: 'PUT',
    body,
  });
}

/** Draws the face of `seed`, any photo gone. */
export function drawFace(seed: string): Promise<AccountWithPermissions> {
  return fetchJson(
    CORE_WEB_API_PATHS.currentAccountAvatarRegeneration,
    AccountWithPermissionsSchema,
    { method: 'POST', body: { seed } },
  );
}
