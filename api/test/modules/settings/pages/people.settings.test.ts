import type { SettingsAppList } from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  act,
  invite,
  listOf,
  pageOf,
  readPage,
  save,
  setPermissions,
} from '../../../support/core-settings';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../../support/test-core';

let core: TestCore;
let admin: TestBrowser;
let adminId: string;
let member: TestBrowser;
let memberId: string;

beforeEach(async () => {
  core = await startTestCore({ signUp: 'closed' });
  admin = createTestBrowser();
  adminId = (await register(core, admin, 'ada@example.com')).account.id;
  member = createTestBrowser();
  const { token } = await invite(core, admin);
  const registered = await member.sendJson(core.api('/api/registrations'), {
    email: 'grace@example.com',
    name: 'Grace Hopper',
    password: 'correct horse battery',
    invitation: token,
  });
  memberId = ((await registered.json()) as { current: { account: { id: string } } }).current.account
    .id;
});
afterEach(() => core.close());

const people = async (browser = admin) =>
  listOf(await pageOf(core, browser, 'administration', 'people'), 'people');
const itemOf = async (id: string) => (await people()).find((item) => item.id === id);
const onPerson = (item: string) => ({ in: { list: 'people', item } });

describe('the people page', () => {
  it('is for those who view people, and changes are for those who manage them', async () => {
    expect((await readPage(core, member, 'administration', 'people')).status).toBe(403);
    expect((await setPermissions(core, member, adminId, [])).status).toBe(403);

    await setPermissions(core, admin, memberId, ['admin:accounts:read']);

    expect((await people(member)).every((item) => item.actions === undefined)).toBe(true);
    expect((await setPermissions(core, member, adminId, [])).status).toBe(403);
    expect((await act(core, member, 'administration', 'invite')).status).toBe(403);
    expect(
      (await save(core, member, 'administration', 'people', { 'sign-up-open': true })).status,
    ).not.toBe(200);
  });

  it('says what each may do, and gives and takes permissions', async () => {
    expect((await itemOf(adminId))?.status?.label).toBe('You');
    expect((await itemOf(adminId))?.description).toContain('All permissions');
    expect((await itemOf(memberId))?.description).toContain('Only their own data');

    expect((await setPermissions(core, admin, memberId, ['admin:apps:write'])).status).toBe(200);
    expect((await itemOf(memberId))?.description).toContain('Manage apps');
  });

  it('asks for the password to change permissions', async () => {
    const done = await setPermissions(core, admin, memberId, ['admin:apps:write'], '');

    expect(done.status).toBe(403);
    expect((await itemOf(memberId))?.description).toContain('Only their own data');
  });

  it('lets nobody give or take what they lack', async () => {
    const managers = ['admin:accounts:read', 'admin:accounts:write'];
    await setPermissions(core, admin, memberId, managers);
    const other = createTestBrowser();
    const { token } = await invite(core, admin);
    const registered = await other.sendJson(core.api('/api/registrations'), {
      email: 'linus@example.com',
      name: 'Linus',
      password: 'correct horse battery',
      invitation: token,
    });
    const { current } = (await registered.json()) as { current: { account: { id: string } } };
    const otherId = current.account.id;

    const up = await setPermissions(core, member, otherId, [...managers, 'admin:apps:write']);
    expect(up.ok).toBe(false);
    expect((await setPermissions(core, member, adminId, [])).ok).toBe(false);
    expect((await itemOf(adminId))?.description).toContain('All permissions');
    expect((await itemOf(otherId))?.description).toContain('Only their own data');
    // Only the toggles the form leaves them.
    const given = await act(core, member, 'administration', 'permissions', {
      ...onPerson(otherId),
      input: { 'accounts-read': true },
      password: TEST_PASSWORD,
    });
    expect(given.status).toBe(200);
  });

  it('says on its card how many accounts and pending invitations there are', async () => {
    await invite(core, admin);
    const index = await admin.request(core.api('/api/settings'));
    const { apps } = (await index.json()) as SettingsAppList;
    expect(apps.find(({ id }) => id === 'core')?.scopes.administration).toMatchObject({
      overview: { summary: '2 accounts, 1 pending invitation' },
    });
  });

  it('lets nobody change their own permissions', async () => {
    // Their row offers no action, so the page refuses the change: nothing is asked of it.
    expect((await itemOf(adminId))?.actions).toBeUndefined();
    expect((await setPermissions(core, admin, adminId, [])).status).toBe(403);
    expect((await itemOf(adminId))?.description).toContain('All permissions');
  });

  it('finds people by name or address', async () => {
    const found = await admin.request(
      core.api('/api/settings/core/administration/pages/people/lists/people?query=hopper'),
    );

    expect(((await found.json()) as { items: { id: string }[] }).items.map(({ id }) => id)).toEqual(
      [memberId],
    );
  });

  it('gives a new password link, but never a way up', async () => {
    const done = await act(core, admin, 'administration', 'reset-password', onPerson(memberId));
    const { reveal } = (await done.json()) as { reveal: { value: string } };
    expect(new URL(reveal.value).pathname).toBe('/password-reset');

    await setPermissions(core, admin, memberId, ['admin:accounts:read', 'admin:accounts:write']);
    const own = await act(core, member, 'administration', 'reset-password', onPerson(adminId));
    expect(own.status).toBe(409);
  });

  it('opens sign-up, which needs no invitation then', async () => {
    const saved = await save(core, admin, 'administration', 'people', { 'sign-up-open': true });

    expect(saved.status).toBe(200);
    const page = await pageOf(core, admin, 'administration', 'people');
    expect(page.blocks.at(-1)).toMatchObject({ block: 'notice' });
  });

  it('offers to send an invitation by email only when an app opens such links', async () => {
    expect((await invite(core, admin, { email: 'linus@example.com' })).actions).toEqual([]);
  });
});
