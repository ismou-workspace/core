import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPasswordAttempts,
  PASSWORD_ATTEMPT_LIMIT,
  PASSWORD_ATTEMPT_WINDOW_MS,
} from '../../../src/modules/accounts/password-attempts';
import { deleteOwnAccount } from '../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';

let core: TestCore;
let browser: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  browser = createTestBrowser();
  await register(core, browser, 'ada@example.com');
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(async () => {
  vi.useRealTimers();
  await core.close();
});

const signIn = (password: string, email = 'ada@example.com') =>
  createTestBrowser().sendJson(core.api(CORE_WEB_API_PATHS.sessions), { email, password });

async function failTimes(times: number, email?: string) {
  for (let attempt = 0; attempt < times; attempt++) {
    expect((await signIn('wrong', email)).status).toBe(401);
  }
}

describe('password attempts', () => {
  it('make an address wait after ten failures, then let it in again', async () => {
    await failTimes(PASSWORD_ATTEMPT_LIMIT);

    const refused = await signIn(TEST_PASSWORD);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBe(PASSWORD_ATTEMPT_WINDOW_MS / 1000);

    vi.advanceTimersByTime(PASSWORD_ATTEMPT_WINDOW_MS);
    expect((await signIn(TEST_PASSWORD)).status).toBe(200);
  });

  it('treat an address without an account the same way, and no other', async () => {
    await failTimes(PASSWORD_ATTEMPT_LIMIT, 'nobody@example.com');

    expect((await signIn('wrong', 'nobody@example.com')).status).toBe(429);
    expect((await signIn(TEST_PASSWORD)).status).toBe(200);
  });

  it('start over after the right password', async () => {
    await failTimes(PASSWORD_ATTEMPT_LIMIT - 1);
    await signIn(TEST_PASSWORD);

    await failTimes(PASSWORD_ATTEMPT_LIMIT);
  });

  it('limit the confirmations of a signed-in account too', async () => {
    const remove = (password: string) => deleteOwnAccount(core, browser, password);
    for (let attempt = 0; attempt < PASSWORD_ATTEMPT_LIMIT; attempt++) {
      expect((await remove('wrong')).status).toBe(403);
    }

    const refused = await remove(TEST_PASSWORD);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).not.toBeNull();
  });

  it('count checks running together', () => {
    const attempts = createPasswordAttempts();
    for (let attempt = 0; attempt < PASSWORD_ATTEMPT_LIMIT; attempt++) attempts.begin('key');
    expect(() => attempts.begin('key')).toThrow('Too many attempts');
  });
});
