import { ADMIN_PERMISSIONS } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
  PASSWORD_RESET_API_PATHS,
  type PasswordResetInfo,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accounts } from '../../../src/modules/accounts/account.entity';
import { PASSWORD_RESET_TTL_MS } from '../../../src/modules/password-resets/password-reset.service';
import { enrollNativeClient, setPermissions } from '../../support/core-settings';
import { MANIFEST, refreshNative, signInNativeClient } from '../../support/native-client';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';

const NEW_PASSWORD = 'a brand new passphrase';

let core: TestCore;
let admin: TestBrowser;
let grace: TestBrowser;
let adminId: string;
let graceId: string;

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  grace = createTestBrowser();
  adminId = (await register(core, admin, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
});
afterEach(async () => {
  vi.useRealTimers();
  await core.close();
});

const tokenOf = ({ url }: { url: string }) => new URL(url).hash.slice(1);

const lookup = (token: string) =>
  createTestBrowser().sendJson(core.api(PASSWORD_RESET_API_PATHS.lookup), { token });

const complete = (token: string, browser = createTestBrowser()) =>
  browser.sendJson(core.api(PASSWORD_RESET_API_PATHS.completion), {
    token,
    password: NEW_PASSWORD,
  });

const signIn = (password: string) =>
  createTestBrowser().sendJson(core.api(CORE_WEB_API_PATHS.sessions), {
    email: 'grace@example.com',
    password,
  });

const signedIn = async (browser: TestBrowser) => {
  const response = await browser.request(core.api(CORE_WEB_API_PATHS.currentSession));
  return ((await response.json()) as CurrentAccountResponse).current;
};

const grant = (accountId: string, permissions: readonly string[]) =>
  setPermissions(core, admin, accountId, permissions);

const changedAt = () =>
  core.database.select().from(accounts).where(eq(accounts.id, graceId)).get()?.passwordChangedAt;

describe('password resets', () => {
  it('set a new password from the link, and sign that browser in', async () => {
    const reset = core.passwordResets.create(graceId, adminId);
    expect(new URL(reset.url).pathname).toBe('/password-reset');
    const info = (await (await lookup(tokenOf(reset))).json()) as PasswordResetInfo;
    expect(info).toEqual({ email: 'grace@example.com', expiresAt: reset.expiresAt });
    expect(changedAt()).toBeNull();

    const browser = createTestBrowser();
    const response = await complete(tokenOf(reset), browser);

    expect(response.status).toBe(200);
    expect((await signedIn(browser))?.account.id).toBe(graceId);
    expect(changedAt()).toBeInstanceOf(Date);
    expect((await signIn(TEST_PASSWORD)).status).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
  });

  it('end every device of the account', async () => {
    await enrollNativeClient(core, admin, MANIFEST);
    const { tokens } = await signInNativeClient(core, grace, MANIFEST.id, {
      scope: 'openid offline_access directory:read',
    });

    await complete(tokenOf(core.passwordResets.create(graceId, adminId)));

    expect(await signedIn(grace)).toBeNull();
    expect((await refreshNative(core, MANIFEST.id, tokens.refresh_token)).status).toBe(400);
    expect(core.devices.list(graceId)).toHaveLength(1);
    expect(await signedIn(admin)).not.toBeNull();
  });

  it('work once, for an hour, the last link given replacing the others', async () => {
    const replaced = tokenOf(core.passwordResets.create(graceId, adminId));
    const token = tokenOf(core.passwordResets.create(graceId, adminId));
    expect((await lookup(replaced)).status).toBe(404);
    expect((await complete(token)).status).toBe(200);
    expect((await complete(token)).status).toBe(404);

    vi.useFakeTimers({ toFake: ['Date'] });
    const late = tokenOf(core.passwordResets.create(graceId, adminId));
    vi.advanceTimersByTime(PASSWORD_RESET_TTL_MS);
    expect((await lookup(late)).status).toBe(404);
  });

  it('let one of two completions racing through', async () => {
    const token = tokenOf(core.passwordResets.create(graceId, adminId));

    const statuses = (await Promise.all([complete(token), complete(token)])).map(
      (response) => response.status,
    );

    expect(statuses.sort()).toEqual([200, 404]);
  });

  it('are refused on oneself, and above one’s own rights', async () => {
    expect(() => core.passwordResets.create(adminId, adminId)).toThrow('your own');
    // Grace administers accounts only: not Ada, who administers everything.
    await grant(graceId, ['admin:accounts:read', 'admin:accounts:write']);
    expect(() => core.passwordResets.create(adminId, graceId)).toThrow('more than you do');
  });

  it('stop working once the account is given more rights than who made them', async () => {
    const linus = createTestBrowser();
    const linusId = (await register(core, linus, 'linus@example.com', 'Linus')).account.id;
    await grant(graceId, ['admin:accounts:read', 'admin:accounts:write']);
    const token = tokenOf(core.passwordResets.create(linusId, graceId));

    await grant(linusId, ADMIN_PERMISSIONS);

    expect((await lookup(token)).status).toBe(404);
  });
});
