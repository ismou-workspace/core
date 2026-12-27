import { DELEGABLE_CORE_PERMISSIONS, fillPath } from '@ismou-workspace/contracts';
import { type AccountList, CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
afterEach(() => core.close());

const permissionsUrl = (accountId: string) =>
  core.api(fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId }));

describe('account management', () => {
  it('is reserved to accounts holding admin:accounts:read', async () => {
    const admin = createTestBrowser();
    const member = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    await register(core, member, 'grace@example.com', 'Grace Hopper');

    expect((await member.request(core.api(CORE_WEB_API_PATHS.accounts))).status).toBe(403);
    const { accounts } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.accounts))
    ).json()) as AccountList;
    expect(accounts.map(({ account }) => account.email)).toEqual([
      'ada@example.com',
      'grace@example.com',
    ]);
  });

  it('updates permissions', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    const member = await register(core, createTestBrowser(), 'grace@example.com');

    const response = await admin.sendJson(
      permissionsUrl(member.account.id),
      { permissions: ['admin:apps:write'] },
      'PUT',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      permissions: [
        'account:read',
        'account:write',
        'artemis:use',
        'admin:apps:write',
        'directory:read',
      ],
    });
  });

  it('grants administration only: every other permission is held by every account', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    const member = await register(core, createTestBrowser(), 'grace@example.com');

    expect(member.permissions).toEqual([...DELEGABLE_CORE_PERMISSIONS]);
    for (const permission of ['directory:read', 'notes.note:read']) {
      const response = await admin.sendJson(
        permissionsUrl(member.account.id),
        { permissions: [permission] },
        'PUT',
      );
      expect(response.status).toBe(400);
    }
  });

  it('refuses changes of their own permissions, so no administrator locks themselves out', async () => {
    const admin = createTestBrowser();
    const { account } = await register(core, admin, 'ada@example.com');

    const response = await admin.sendJson(permissionsUrl(account.id), { permissions: [] }, 'PUT');
    expect(response.status).toBe(403);
    const { accounts } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.accounts))
    ).json()) as AccountList;
    expect(accounts[0]?.permissions).toContain('admin:accounts:write');
  });

  it('rejects unauthenticated requests', async () => {
    expect((await createTestBrowser().request(core.api(CORE_WEB_API_PATHS.accounts))).status).toBe(
      401,
    );
  });
});
