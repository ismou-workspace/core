import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
beforeEach(async () => {
  core = await startTestCore();
});
afterEach(() => core.close());

describe('account preferences', () => {
  it('speaks English by default, then the language the account picks', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    const session = async () =>
      (await (
        await browser.request(core.api(CORE_WEB_API_PATHS.currentSession))
      ).json()) as CurrentAccountResponse;

    expect((await session()).preferences).toEqual(DEFAULT_PREFERENCES);

    const response = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccountPreferences),
      { locale: 'fr' },
      'PATCH',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ...DEFAULT_PREFERENCES, locale: 'fr' });
    expect((await session()).preferences).toEqual({ ...DEFAULT_PREFERENCES, locale: 'fr' });
  });

  it('keeps each display and notification choice, leaving the others', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');
    const patch = (body: object) =>
      browser.sendJson(core.api(CORE_WEB_API_PATHS.currentAccountPreferences), body, 'PATCH');

    await patch({ compactRows: true, notifications: 'none' });
    const response = await patch({ reducedMotion: true });

    expect(await response.json()).toEqual({
      ...DEFAULT_PREFERENCES,
      compactRows: true,
      reducedMotion: true,
      notifications: 'none',
    });
  });

  it('refuses a language the platform does not speak, and strangers', async () => {
    const browser = createTestBrowser();
    await register(core, browser, 'ada@example.com');

    const unknown = await browser.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccountPreferences),
      { locale: 'de' },
      'PATCH',
    );
    const anonymous = await createTestBrowser().sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccountPreferences),
      { locale: 'fr' },
      'PATCH',
    );

    expect(unknown.status).toBe(400);
    expect(anonymous.status).toBe(401);
  });
});
