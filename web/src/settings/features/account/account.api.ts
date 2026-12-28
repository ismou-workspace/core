import {
  type AccountWithPermissions,
  AccountWithPermissionsSchema,
  CORE_WEB_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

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
