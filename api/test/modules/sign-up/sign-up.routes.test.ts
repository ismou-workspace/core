import { type ApiErrorBody, CORE_PERMISSIONS } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
  INVITATION_PARAM,
  type RegistrationPolicy,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { accounts } from '../../../src/modules/accounts/account.entity';
import { act, invite, listOf, pageOf } from '../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';

let core: TestCore;
afterEach(() => core.close());

const start = async () => {
  core = await startTestCore({ signUp: 'closed' });
  return core;
};

const policy = async (token?: string) => {
  const query = token ? `?${INVITATION_PARAM}=${encodeURIComponent(token)}` : '';
  return (await (
    await fetch(core.api(`${CORE_WEB_API_PATHS.registrationPolicy}${query}`))
  ).json()) as RegistrationPolicy;
};

const signUp = (email: string, invitation?: string) =>
  createTestBrowser().sendJson(core.api(CORE_WEB_API_PATHS.registrations), {
    email,
    name: 'Someone',
    password: TEST_PASSWORD,
    ...(invitation && { invitation }),
  });

/** The first account: the administrator, signed in. */
async function administrator(): Promise<TestBrowser> {
  const browser = createTestBrowser();
  await register(core, browser, 'ada@example.com');
  return browser;
}

describe('setting up the platform', () => {
  it('lets the first account in, as its administrator, and then closes', async () => {
    await start();
    expect(await policy()).toEqual({ mode: 'setup', invitation: null, invitationRefused: false });

    const admin = await administrator();
    const current = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.currentSession))
    ).json()) as CurrentAccountResponse;

    expect(current.current?.permissions.toSorted()).toEqual([...CORE_PERMISSIONS].sort());
    expect((await policy()).mode).toBe('invitation');
    const refused = await signUp('grace@example.com');
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as ApiErrorBody).error.message).toMatch(/invitation/);
  });
});

describe('invitations', () => {
  it('let one account in, once', async () => {
    await start();
    const admin = await administrator();
    const { token, url } = await invite(core, admin);

    expect(new URL(url).pathname).toBe('/register');
    expect(await policy(token)).toEqual({
      mode: 'invitation',
      invitation: { email: null, name: null, invitedBy: 'Ada Lovelace' },
      invitationRefused: false,
    });

    const used = await signUp('grace@example.com', token);
    expect(used.status).toBe(201);
    const again = await signUp('linus@example.com', token);
    expect(again.status).toBe(403);
    expect((await policy(token)).invitation).toBeNull();

    const page = await pageOf(core, admin, 'administration', 'people');
    expect(listOf(page, 'invitations')).toMatchObject([
      { description: 'Used by Someone', status: { tone: 'success', label: 'Used' } },
    ]);
  });

  it('say whom they are for and who invites, until that account is deleted', async () => {
    await start();
    const admin = await administrator();
    const { token } = await invite(core, admin, { name: 'Grace' });
    expect((await policy(token)).invitation).toEqual({
      email: null,
      name: 'Grace',
      invitedBy: 'Ada Lovelace',
    });

    core.database.delete(accounts).run();

    expect((await policy(token)).invitation).toMatchObject({ invitedBy: null });
  });

  it('are for their address only, when they name one', async () => {
    await start();
    const admin = await administrator();
    const { token } = await invite(core, admin, { email: 'Grace@Example.com' });

    expect((await policy(token)).invitation).toEqual({
      email: 'grace@example.com',
      name: null,
      invitedBy: 'Ada Lovelace',
    });
    expect((await signUp('linus@example.com', token)).status).toBe(403);
    expect((await signUp('grace@example.com', token)).status).toBe(201);
  });

  it('stop working once cancelled, but stay listed once used', async () => {
    await start();
    const admin = await administrator();
    const used = await invite(core, admin, { name: 'Used' });
    await signUp('grace@example.com', used.token);
    const cancelled = await invite(core, admin, { name: 'Cancelled' });
    const items = async () =>
      listOf(await pageOf(core, admin, 'administration', 'people'), 'invitations');
    const idOf = async (title: string) =>
      (await items()).find((item) => item.title === title)?.id ?? '';

    const cancel = async (id: string) =>
      act(core, admin, 'administration', 'cancel-invitation', {
        in: { list: 'invitations', item: id },
      });

    expect((await cancel(await idOf('Used'))).status).toBe(409);
    expect((await cancel(await idOf('Cancelled'))).status).toBe(200);
    expect((await items()).map(({ title }) => title)).toEqual(['Used']);
    expect((await signUp('linus@example.com', cancelled.token)).status).toBe(403);
  });

  it('are refused with an unknown or forged token', async () => {
    await start();
    await administrator();

    expect((await signUp('grace@example.com', 'x'.repeat(43))).status).toBe(403);
    expect((await policy('../../etc')).invitation).toBeNull();
  });

  it('are made by administrators of accounts only', async () => {
    await start();
    const admin = await administrator();
    const { token } = await invite(core, admin);
    const member = createTestBrowser();
    const registered = await member.sendJson(core.api(CORE_WEB_API_PATHS.registrations), {
      email: 'grace@example.com',
      name: 'Grace',
      password: TEST_PASSWORD,
      invitation: token,
    });
    expect(registered.status).toBe(201);

    const created = await act(core, member, 'administration', 'invite');
    expect(created.status).toBe(403);
  });
});
