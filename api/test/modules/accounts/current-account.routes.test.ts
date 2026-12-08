import { fillPath } from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
afterEach(() => core.close());

const NEW_PASSWORD = 'a brand new passphrase';

const signIn = (browser: TestBrowser, email: string, password = TEST_PASSWORD) =>
  browser.sendJson(core.api(CORE_WEB_API_PATHS.sessions), { email, password });

async function isSignedIn(browser: TestBrowser): Promise<boolean> {
  const response = await browser.request(core.api(CORE_WEB_API_PATHS.currentSession));
  return ((await response.json()) as CurrentAccountResponse).current !== null;
}

describe('profile', () => {
  it('updates the name and the normalized email of the signed-in account', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');

    const response = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccount),
      { name: ' Ada King ', email: ' Countess@Example.com ' },
      'PATCH',
    );
    expect(response.status).toBe(200);
    const updated = (await response.json()) as AccountWithPermissions;
    expect(updated.account).toMatchObject({ name: 'Ada King', email: 'countess@example.com' });
    expect((await signIn(createTestBrowser(), 'countess@example.com')).status).toBe(200);
  });

  it('refuses an email already used by another account, but accepts its own', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    await register(core, createTestBrowser(), 'grace@example.com');

    const update = (email: string) =>
      browser.sendJson(core.api(CORE_WEB_API_PATHS.currentAccount), { email }, 'PATCH');
    expect((await update('grace@example.com')).status).toBe(409);
    expect((await update('ada@example.com')).status).toBe(200);
  });

  it('requires at least one valid field and a signed-in account', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    const url = core.api(CORE_WEB_API_PATHS.currentAccount);

    expect((await browser.sendJson(url, {}, 'PATCH')).status).toBe(400);
    expect((await browser.sendJson(url, { name: '  ' }, 'PATCH')).status).toBe(400);
    expect((await createTestBrowser().sendJson(url, { name: 'Eve' }, 'PATCH')).status).toBe(401);
  });
});

describe('password change', () => {
  const changePassword = (browser: TestBrowser, currentPassword: string) =>
    browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccountPassword),
      { currentPassword, newPassword: NEW_PASSWORD },
      'PUT',
    );

  it('checks the current password', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');

    expect((await changePassword(browser, 'not my password')).status).toBe(403);
    expect(await isSignedIn(browser)).toBe(true);
    expect((await signIn(createTestBrowser(), 'ada@example.com')).status).toBe(200);
  });

  it('changes the password and signs every other browser out', async () => {
    const browser = createTestBrowser();
    const otherBrowser = createTestBrowser();
    const otherAccount = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    await signIn(otherBrowser, 'ada@example.com');
    await register(core, otherAccount, 'grace@example.com');

    expect((await changePassword(browser, TEST_PASSWORD)).status).toBe(204);

    expect(await isSignedIn(browser)).toBe(true);
    expect(await isSignedIn(otherBrowser)).toBe(false);
    expect(await isSignedIn(otherAccount)).toBe(true);
    expect((await signIn(createTestBrowser(), 'ada@example.com')).status).toBe(401);
    expect((await signIn(createTestBrowser(), 'ada@example.com', NEW_PASSWORD)).status).toBe(200);
  });

  it('enforces the minimum length of the new password', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');

    const response = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccountPassword),
      { currentPassword: TEST_PASSWORD, newPassword: 'short' },
      'PUT',
    );
    expect(response.status).toBe(400);
  });
});

describe('account deletion', () => {
  const deleteAccount = (browser: TestBrowser, password = TEST_PASSWORD) =>
    browser.sendJson(core.api(CORE_WEB_API_PATHS.currentAccount), { password }, 'DELETE');

  it('deletes the account, signs it out everywhere and frees its email', async () => {
    await register(core, createTestBrowser(), 'ada@example.com');
    const browser = createTestBrowser();
    const otherBrowser = createTestBrowser();
    await register(core, browser, 'grace@example.com');
    await signIn(otherBrowser, 'grace@example.com');

    const response = await deleteAccount(browser);
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toMatch(/^ismou_core_session=;/);

    expect(await isSignedIn(browser)).toBe(false);
    expect(await isSignedIn(otherBrowser)).toBe(false);
    expect((await signIn(createTestBrowser(), 'grace@example.com')).status).toBe(401);
    await register(core, createTestBrowser(), 'grace@example.com');
  });

  it('requires the password', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    await register(core, createTestBrowser(), 'grace@example.com');

    expect((await deleteAccount(browser, 'not my password')).status).toBe(403);
    expect(await isSignedIn(browser)).toBe(true);
  });

  it('never deletes the last account able to edit grants', async () => {
    const admin = createTestBrowser();
    await register(core, admin, 'ada@example.com');
    const member = await register(core, createTestBrowser(), 'grace@example.com');

    expect((await deleteAccount(admin)).status).toBe(409);

    // Once another account can edit grants, the first one may leave.
    await admin.sendJson(
      core.api(fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId: member.account.id })),
      { permissions: ['admin:accounts:write'] },
      'PUT',
    );
    expect((await deleteAccount(admin)).status).toBe(204);
  });
});
