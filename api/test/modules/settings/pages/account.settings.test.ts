import { type ApiErrorBody, CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  act,
  deleteOwnAccount,
  pageOf,
  save,
  setPermissions,
} from '../../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../../support/test-core';

const NEW_PASSWORD = 'a brand new passphrase';

let core: TestCore;
let browser: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  browser = createTestBrowser();
  await register(core, browser, 'ada@example.com');
});
afterEach(() => core.close());

const signIn = (as: TestBrowser, email: string, password = TEST_PASSWORD) =>
  as.sendJson(core.api(CORE_WEB_API_PATHS.sessions), { email, password });

const current = async (as: TestBrowser) =>
  (await (
    await as.request(core.api(CORE_WEB_API_PATHS.currentSession))
  ).json()) as CurrentAccountResponse;

const fieldsError = async (response: Response) =>
  ((await response.json()) as ApiErrorBody).error.fields;

const change = (input: object, as = browser) =>
  act(core, as, 'account', 'change-password', {
    input: { current: TEST_PASSWORD, next: NEW_PASSWORD, confirm: NEW_PASSWORD, ...input },
  });

describe('the account page', () => {
  it('is in the overview the bar searches', async () => {
    const response = await browser.request(core.api(CORE_SETTINGS_PATHS.index));

    const { apps } = (await response.json()) as {
      apps: { id: string; scopes: { account: { overview: { entries: { label: string }[] } } } }[];
    };
    expect(apps.at(-1)?.id).toBe('core');
    expect(apps.at(-1)?.scopes.account.overview.entries.map(({ label }) => label)).toContain(
      'Change password',
    );
  });

  it('changes the name and email from the profile, refusing another account’s address', async () => {
    await register(core, createTestBrowser(), 'grace@example.com');
    const patch = (body: object) =>
      browser.sendJson(core.api(CORE_WEB_API_PATHS.currentAccount), body, 'PATCH');

    expect((await patch({ name: ' Ada King ' })).status).toBe(200);
    expect((await patch({ email: 'Countess@Example.com' })).status).toBe(200);
    const taken = await patch({ email: 'grace@example.com' });

    expect(taken.status).toBe(409);
    expect((await current(browser)).current?.account).toMatchObject({
      name: 'Ada King',
      email: 'countess@example.com',
    });
  });

  it('lists neither name nor email on the page: the profile edits them', async () => {
    const page = await pageOf(core, browser, 'account', 'main');
    const fields = page.blocks.flatMap((block) =>
      block.block === 'section' ? (block.fields ?? []).map((field) => field.id) : [],
    );

    expect(fields).not.toContain('name');
    expect(fields).not.toContain('email');
  });

  it('keeps preferences, and speaks the language picked', async () => {
    for (const values of [
      { locale: 'fr' },
      { notifications: 'all' },
      { 'compact-rows': true },
      { 'reduced-motion': true },
    ]) {
      expect((await save(core, browser, 'account', 'main', values)).status).toBe(200);
    }

    expect((await current(browser)).preferences).toEqual({
      locale: 'fr',
      notifications: 'all',
      compactRows: true,
      reducedMotion: true,
    });
    expect((await pageOf(core, browser, 'account', 'main')).title).toBe('Compte');
  });

  it('changes the password and signs every other browser out', async () => {
    const other = createTestBrowser();
    await signIn(other, 'ada@example.com');

    expect((await change({ current: 'not my password' })).status).toBe(422);
    expect(await fieldsError(await change({ confirm: 'different passphrase' }))).toHaveProperty(
      'confirm',
    );
    expect((await change({ next: 'short', confirm: 'short' })).status).toBe(422);
    expect((await current(other)).current).not.toBeNull();

    expect((await change({})).status).toBe(200);

    expect((await current(browser)).current).not.toBeNull();
    expect((await current(other)).current).toBeNull();
    expect((await signIn(createTestBrowser(), 'ada@example.com', NEW_PASSWORD)).status).toBe(200);
  });

  it('signs this browser out', async () => {
    const done = await act(core, browser, 'account', 'sign-out');

    expect(await done.json()).toEqual({ open: '/sign-in' });
    expect((await current(browser)).current).toBeNull();
  });

  it('deletes the account for its password, freeing its email', async () => {
    const grace = createTestBrowser();
    await register(core, grace, 'grace@example.com');

    expect((await act(core, grace, 'account', 'delete-account')).status).toBe(403);
    expect((await deleteOwnAccount(core, grace, 'not my password')).status).toBe(403);
    expect((await deleteOwnAccount(core, grace)).status).toBe(200);

    expect((await current(grace)).current).toBeNull();
    await register(core, createTestBrowser(), 'grace@example.com');
  });

  it('never deletes the last account able to manage people', async () => {
    const grace = await register(core, createTestBrowser(), 'grace@example.com');

    expect((await deleteOwnAccount(core, browser)).status).toBe(409);

    await setPermissions(core, browser, grace.account.id, ['admin:accounts:write']);
    expect((await deleteOwnAccount(core, browser)).status).toBe(200);
  });
});
