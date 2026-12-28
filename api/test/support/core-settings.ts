import {
  ADMIN_PERMISSIONS,
  CORE_SETTINGS_PATHS,
  fillPath,
  type SettingsBlock,
  type SettingsListItem,
  type SettingsPage,
  type SettingsScope,
} from '@ismou-workspace/contracts';
import { CORE_SETTINGS_APP_ID, INVITATION_PARAM } from '@ismou-workspace/core-contracts';
import type { TestBrowser } from '@ismou-workspace/test-kit';
import type { TestCore } from './test-core';
import { TEST_PASSWORD } from './test-core';

/* The core's own settings, used as its Settings page uses them. */

const appId = CORE_SETTINGS_APP_ID;

/** `?of=`: what the page is about. */
const about = (url: string, of: string | undefined) => (of ? `${url}?of=${of}` : url);

export const pageUrl = (core: TestCore, scope: SettingsScope, page: string, of?: string) =>
  about(core.api(fillPath(CORE_SETTINGS_PATHS.page, { appId, scope, page })), of);

export const readPage = (
  core: TestCore,
  browser: TestBrowser,
  scope: SettingsScope,
  page: string,
  of?: string,
) => browser.request(pageUrl(core, scope, page, of));

export async function pageOf(
  core: TestCore,
  browser: TestBrowser,
  scope: SettingsScope,
  page: string,
  of?: string,
) {
  const response = await readPage(core, browser, scope, page, of);
  if (!response.ok) throw new Error(`No page (${response.status}): ${await response.text()}`);
  return (await response.json()) as SettingsPage;
}

export const save = (
  core: TestCore,
  browser: TestBrowser,
  scope: SettingsScope,
  page: string,
  values: Record<string, unknown>,
) => browser.sendJson(pageUrl(core, scope, page), { values }, 'PATCH');

export interface ActionCall {
  input?: Record<string, unknown>;
  in?: { list: string; item: string };
  password?: string;
  of?: string;
}

export const act = (
  core: TestCore,
  browser: TestBrowser,
  scope: SettingsScope,
  action: string,
  { of, input = {}, ...call }: ActionCall = {},
) =>
  browser.sendJson(
    about(core.api(fillPath(CORE_SETTINGS_PATHS.action, { appId, scope, action })), of),
    { input, ...call },
  );

export function listOf(page: SettingsPage, id: string): SettingsListItem[] {
  const list = page.blocks.find(
    (block): block is Extract<SettingsBlock, { block: 'list' }> =>
      block.block === 'list' && block.id === id,
  );
  if (!list) throw new Error(`No list ${id}.`);
  return list.items;
}

export const deleteOwnAccount = (core: TestCore, browser: TestBrowser, password = TEST_PASSWORD) =>
  act(core, browser, 'account', 'delete-account', { password });

const FIELDS = {
  'admin:accounts:read': 'accounts-read',
  'admin:accounts:write': 'accounts-write',
  'admin:apps:read': 'apps-read',
  'admin:apps:write': 'apps-write',
  'admin:logs:read': 'logs-read',
} as const;

export const setPermissions = (
  core: TestCore,
  admin: TestBrowser,
  accountId: string,
  permissions: readonly string[],
  password: string | undefined = TEST_PASSWORD,
) =>
  act(core, admin, 'administration', 'permissions', {
    ...(password && { password }),
    in: { list: 'people', item: accountId },
    input: Object.fromEntries(
      ADMIN_PERMISSIONS.map((each) => [
        FIELDS[each as keyof typeof FIELDS],
        permissions.includes(each),
      ]),
    ),
  });

/** Invites someone: the link the answer shows once, and its token. */
export async function invite(
  core: TestCore,
  admin: TestBrowser,
  input: Record<string, unknown> = {},
) {
  const response = await act(core, admin, 'administration', 'invite', { input });
  if (!response.ok) throw new Error(`No invitation (${response.status}).`);
  const { reveal } = (await response.json()) as {
    reveal: { value: string; actions?: { to: { path: string } }[] };
  };
  const url = reveal.value;
  return {
    url,
    token: new URL(url).searchParams.get(INVITATION_PARAM) ?? '',
    actions: reveal.actions ?? [],
  };
}

export const removeApp = (core: TestCore, admin: TestBrowser, app: string, deleteFiles = false) =>
  act(core, admin, 'administration', 'remove-app', { of: app, input: { delete: deleteFiles } });

export const enrollNativeClient = (core: TestCore, admin: TestBrowser, manifest: unknown) =>
  act(core, admin, 'administration', 'enroll-client', {
    input: { manifest: JSON.stringify(manifest) },
  });

export const removeNativeClient = (core: TestCore, admin: TestBrowser, clientId: string) =>
  act(core, admin, 'administration', 'remove-client', {
    in: { list: 'clients', item: clientId },
  });

export const restartApp = (core: TestCore, admin: TestBrowser, app: string) =>
  act(core, admin, 'administration', 'restart', { of: app });

export const uninstallApp = (core: TestCore, admin: TestBrowser, app: string, deleteData = false) =>
  act(core, admin, 'administration', 'uninstall', { of: app, input: { delete: deleteData } });
