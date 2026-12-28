import { CORE_PERMISSIONS, DELEGABLE_CORE_PERMISSIONS } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startProviderApp } from '../../support/entity-consumer';
import { PROTECTED_PATH } from '../../support/test-app';
import {
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
afterEach(() => core.close());

const currentAccount = async (browser: TestBrowser) =>
  (
    (await (
      await browser.request(core.api(CORE_WEB_API_PATHS.currentSession))
    ).json()) as CurrentAccountResponse
  ).current;

describe('registration', () => {
  it('makes the first account an administrator and the next ones regular accounts', async () => {
    const first = await register(core, createTestBrowser(), 'ada@example.com');
    const second = await register(core, createTestBrowser(), 'grace@example.com', 'Grace Hopper');

    expect(first.permissions.toSorted()).toEqual([...CORE_PERMISSIONS].sort());
    expect(second.permissions.toSorted()).toEqual([...DELEGABLE_CORE_PERMISSIONS].sort());
  });

  it('normalizes emails and refuses duplicates', async () => {
    const { account } = await register(core, createTestBrowser(), '  Ada@Example.COM ');
    expect(account.email).toBe('ada@example.com');

    const duplicate = await createTestBrowser().sendJson(
      core.api(CORE_WEB_API_PATHS.registrations),
      {
        email: 'ada@example.com',
        name: 'Other',
        password: TEST_PASSWORD,
      },
    );
    expect(duplicate.status).toBe(409);
  });

  it('validates input', async () => {
    const response = await createTestBrowser().sendJson(
      core.api(CORE_WEB_API_PATHS.registrations),
      {
        email: 'not an email',
        name: '',
        password: 'short',
      },
    );
    expect(response.status).toBe(400);
  });
});

describe('browser session', () => {
  it('signs out of the apps too, and of no other browser', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    const other = createTestBrowser();
    await other.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
      email: 'ada@example.com',
      password: TEST_PASSWORD,
    });
    const notes = await startProviderApp(core, browser, 'notes', 'Notes');
    const appStatus = async (from: TestBrowser) =>
      (await from.request(notes.app.endpoint(PROTECTED_PATH))).status;
    await signInToApp(browser, notes.app);
    await signInToApp(other, notes.app);

    await browser.request(core.api(CORE_WEB_API_PATHS.currentSession), { method: 'DELETE' });

    await vi.waitFor(async () => expect(await appStatus(browser)).toBe(401));
    expect(await appStatus(other)).toBe(200);
    expect(await currentAccount(other)).not.toBeNull();
    await notes.app.close();
  });

  it('signs in, reports the current account and signs out', async () => {
    await register(core, createTestBrowser(), 'ada@example.com');
    const browser = createTestBrowser();
    expect(await currentAccount(browser)).toBeNull();

    const signIn = await browser.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
      email: 'ada@example.com',
      password: TEST_PASSWORD,
    });
    expect(signIn.status).toBe(200);
    expect((await currentAccount(browser))?.account.email).toBe('ada@example.com');

    const signOut = await browser.request(core.api(CORE_WEB_API_PATHS.currentSession), {
      method: 'DELETE',
    });
    expect(signOut.status).toBe(204);
    expect(await currentAccount(browser)).toBeNull();
  });

  it('answers the same way for a wrong password and an unknown email', async () => {
    await register(core, createTestBrowser(), 'ada@example.com');
    const attempt = (email: string) =>
      createTestBrowser().sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
        email,
        password: 'wrong',
      });

    const wrongPassword = await attempt('ada@example.com');
    const unknownEmail = await attempt('nobody@example.com');
    expect(wrongPassword.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
  });
});
