import { AccountPreferencesSchema, type AvatarRegeneration } from '@ismou-workspace/contracts';
import {
  type AccountDeletion,
  type AccountPreferencesUpdate,
  type AccountUpdate,
  AccountWithPermissionsSchema,
  CORE_WEB_API_PATHS,
  type PasswordChange,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function updateAccount(update: AccountUpdate) {
  return fetchJson(CORE_WEB_API_PATHS.currentAccount, AccountWithPermissionsSchema, {
    method: 'PATCH',
    body: update,
  });
}

export function uploadAvatar(picture: File) {
  const body = new FormData();
  body.set('file', picture);
  return fetchJson(CORE_WEB_API_PATHS.currentAccountAvatarPhoto, AccountWithPermissionsSchema, {
    method: 'PUT',
    body,
  });
}

export function regenerateAvatar(regeneration: AvatarRegeneration) {
  return fetchJson(
    CORE_WEB_API_PATHS.currentAccountAvatarRegeneration,
    AccountWithPermissionsSchema,
    {
      method: 'POST',
      body: regeneration,
    },
  );
}

export function updatePreferences(update: AccountPreferencesUpdate) {
  return fetchJson(CORE_WEB_API_PATHS.currentAccountPreferences, AccountPreferencesSchema, {
    method: 'PATCH',
    body: update,
  });
}

export function changePassword(change: PasswordChange) {
  return fetchNoContent(CORE_WEB_API_PATHS.currentAccountPassword, { method: 'PUT', body: change });
}

export function deleteAccount(deletion: AccountDeletion) {
  return fetchNoContent(CORE_WEB_API_PATHS.currentAccount, { method: 'DELETE', body: deletion });
}
