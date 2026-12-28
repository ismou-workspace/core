import { CORE_WEB_API_PATHS, type CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, listOf, pageOf } from '../../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../../support/test-core';

let core: TestCore;
let here: TestBrowser;
let there: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  here = createTestBrowser();
  there = createTestBrowser();
  await register(core, here, 'ada@example.com');
  await there.sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
    email: 'ada@example.com',
    password: TEST_PASSWORD,
  });
});
afterEach(() => core.close());

const signedIn = async (browser: TestBrowser) =>
  (
    (await (
      await browser.request(core.api(CORE_WEB_API_PATHS.currentSession))
    ).json()) as CurrentAccountResponse
  ).current !== null;

const devices = async () => listOf(await pageOf(core, here, 'account', 'devices'), 'devices');
const other = async () => (await devices()).find((item) => !item.status)?.id ?? '';
const on = (item: string) => ({ in: { list: 'devices', item } });

describe('the devices page', () => {
  it('marks this device, which it doesn’t sign out', async () => {
    const items = await devices();

    expect(items).toHaveLength(2);
    const current = items.find((item) => item.status);
    expect(current?.status?.label).toBe('This device');
    expect(current?.actions).toBeUndefined();
    const refused = await act(core, here, 'account', 'sign-out-device', on(current?.id ?? ''));
    expect(refused.status).toBe(404);
  });

  it('signs a browser out, and brings it back with undo', async () => {
    const id = await other();

    const done = await act(core, here, 'account', 'sign-out-device', on(id));
    const { undo } = (await done.json()) as { undo: { action: string; call: object } };
    expect(await signedIn(there)).toBe(false);

    const restored = await act(core, here, 'account', undo.action, undo.call);
    expect(restored.status).toBe(200);
    expect(await signedIn(there)).toBe(true);
  });

  it('signs all other devices out', async () => {
    expect((await act(core, here, 'account', 'sign-out-others')).status).toBe(200);

    expect(await devices()).toHaveLength(1);
    expect(await signedIn(there)).toBe(false);
    expect(await signedIn(here)).toBe(true);
  });
});
