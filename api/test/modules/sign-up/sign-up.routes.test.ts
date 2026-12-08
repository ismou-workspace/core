import { type ApiErrorBody, CORE_PERMISSIONS, fillPath } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type CreatedInvitation,
  type CurrentAccountResponse,
  INVITATION_PARAM,
  type InvitationList,
  type RegistrationPolicy,
  type SignUpSetting,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, describe, expect, it } from 'vitest';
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

async function invite(admin: TestBrowser, body: object = {}) {
  const response = await admin.sendJson(core.api(CORE_WEB_API_PATHS.invitations), body);
  expect(response.status).toBe(201);
  const created = (await response.json()) as CreatedInvitation;
  return { ...created, token: new URL(created.url).searchParams.get(INVITATION_PARAM) ?? '' };
}

describe('setting up the platform', () => {
  it('lets the first account in, as its administrator, and then closes', async () => {
    await start();
    expect(await policy()).toEqual({ mode: 'setup', invitation: null });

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

describe('the sign-up setting', () => {
  it('opens sign-up to anyone, for administrators of accounts only', async () => {
    await start();
    const admin = await administrator();
    const member = createTestBrowser();

    const opened = await admin.sendJson(
      core.api(CORE_WEB_API_PATHS.signUpSetting),
      { open: true },
      'PUT',
    );
    expect((await opened.json()) as SignUpSetting).toEqual({ open: true });
    expect((await policy()).mode).toBe('open');
    expect((await signUp('grace@example.com')).status).toBe(201);

    await register(core, member, 'linus@example.com');
    const forbidden = await member.sendJson(
      core.api(CORE_WEB_API_PATHS.signUpSetting),
      { open: false },
      'PUT',
    );
    expect(forbidden.status).toBe(403);
    expect(await (await member.request(core.api(CORE_WEB_API_PATHS.signUpSetting))).status).toBe(
      403,
    );
  });
});

describe('invitations', () => {
  it('let one account in, once', async () => {
    await start();
    const admin = await administrator();
    const { invitation, token, url } = await invite(admin);

    expect(new URL(url).pathname).toBe('/register');
    expect(invitation.state).toBe('pending');
    expect(await policy(token)).toEqual({ mode: 'invitation', invitation: { email: null } });

    const used = await signUp('grace@example.com', token);
    expect(used.status).toBe(201);
    const again = await signUp('linus@example.com', token);
    expect(again.status).toBe(403);
    expect((await policy(token)).invitation).toBeNull();

    const { invitations } = (await (
      await admin.request(core.api(CORE_WEB_API_PATHS.invitations))
    ).json()) as InvitationList;
    expect(invitations[0]).toMatchObject({
      id: invitation.id,
      state: 'used',
      createdBy: { name: 'Ada Lovelace' },
      usedBy: { name: 'Someone' },
    });
  });

  it('are for their address only, when they name one', async () => {
    await start();
    const admin = await administrator();
    const { token } = await invite(admin, { email: 'Grace@Example.com' });

    expect((await policy(token)).invitation).toEqual({ email: 'grace@example.com' });
    expect((await signUp('linus@example.com', token)).status).toBe(403);
    expect((await signUp('grace@example.com', token)).status).toBe(201);
  });

  it('stop working once revoked, but stay listed once used', async () => {
    await start();
    const admin = await administrator();
    const revoked = await invite(admin);
    const used = await invite(admin);
    await signUp('grace@example.com', used.token);

    const revoke = (id: string) =>
      admin.request(core.api(fillPath(CORE_WEB_API_PATHS.invitation, { invitationId: id })), {
        method: 'DELETE',
      });
    expect((await revoke(revoked.invitation.id)).status).toBe(204);
    expect((await revoke(used.invitation.id)).status).toBe(409);
    expect((await signUp('linus@example.com', revoked.token)).status).toBe(403);
  });

  it('are refused with an unknown or forged token', async () => {
    await start();
    await administrator();

    expect((await signUp('grace@example.com', 'x'.repeat(43))).status).toBe(403);
    expect((await policy('../../etc')).invitation).toBeNull();
  });

  it('are created by administrators of accounts only', async () => {
    await start();
    const admin = await administrator();
    const { token } = await invite(admin);
    const member = createTestBrowser();
    const registered = await member.sendJson(core.api(CORE_WEB_API_PATHS.registrations), {
      email: 'grace@example.com',
      name: 'Grace',
      password: TEST_PASSWORD,
      invitation: token,
    });
    expect(registered.status).toBe(201);

    const created = await member.sendJson(core.api(CORE_WEB_API_PATHS.invitations), {});
    expect(created.status).toBe(403);
  });
});
