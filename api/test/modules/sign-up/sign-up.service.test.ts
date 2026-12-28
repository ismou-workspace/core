import { resolve } from 'node:path';
import { IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCoreDatabase } from '../../../src/database/core-database';
import { createAccountRepository } from '../../../src/modules/accounts/account.repository';
import { createInstanceSettingRepository } from '../../../src/modules/settings/instance-setting.repository';
import { createInvitationRepository } from '../../../src/modules/sign-up/invitation.repository';
import { createSignUpService } from '../../../src/modules/sign-up/sign-up.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Date('2026-12-01T10:00:00.000Z');

let database: ReturnType<typeof openCoreDatabase>;
let clock: Date;
let accounts: number;
let adminId: string;
const recordActivity = vi.fn();

const advance = (days: number) => {
  clock = new Date(clock.getTime() + days * DAY_MS);
};

const service = () =>
  createSignUpService({
    settings: createInstanceSettingRepository(database.database),
    invitations: createInvitationRepository(database.database),
    countAccounts: () => accounts,
    coreUrl: 'http://core.test',
    recordActivity,
    now: () => clock,
  });

const tokenOf = (url: string) => new URL(url).searchParams.get('invitation') ?? '';

beforeEach(() => {
  database = openCoreDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../../drizzle'),
  });
  clock = START;
  accounts = 1;
  recordActivity.mockClear();
  adminId = createAccountRepository(database.database, { coreUrl: 'http://core.test' }).create({
    email: 'ada@example.com',
    name: 'Ada',
    passwordHash: 'x',
    avatar: 'generated:7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f',
    permissions: [],
  });
});
afterEach(() => database.close());

describe('sign-up service', () => {
  it('lets an invitation lapse after its lifetime, then forgets it a month later', () => {
    const signUp = service();
    const { invitation, url } = signUp.create({ expiresInDays: 1 }, adminId);
    const token = tokenOf(url);

    expect(signUp.policy(token).invitation).toEqual({ email: null, name: null, invitedBy: 'Ada' });
    advance(1);
    expect(signUp.policy(token).invitation).toBeNull();
    expect(() => signUp.admit({ email: 'grace@example.com', invitation: token })).toThrow(
      /used, revoked or has expired/,
    );
    expect(signUp.list().invitations[0]).toMatchObject({ id: invitation.id, state: 'expired' });

    advance(30);
    expect(signUp.list().invitations).toEqual([]);
  });

  it('uses an invitation up once, even when two sign-ups race for it', () => {
    const signUp = service();
    const token = tokenOf(signUp.create({}, adminId).url);
    const first = signUp.admit({ email: 'grace@example.com', invitation: token });
    const second = signUp.admit({ email: 'linus@example.com', invitation: token });

    first.commit(adminId);

    expect(() => second.commit(adminId)).toThrow(/could not be used up/);
  });

  it('asks no invitation of the first account, nor while sign-up is open', () => {
    const signUp = service();
    accounts = 0;
    expect(signUp.admit({ email: 'ada@example.com' }).invitationId).toBeUndefined();
    accounts = 1;
    expect(() => signUp.admit({ email: 'grace@example.com' })).toThrow(/closed/);
    signUp.setOpen(true, adminId);
    expect(signUp.admit({ email: 'grace@example.com' }).invitationId).toBeUndefined();
  });

  it('records a change of the setting once, not a repeat of it', () => {
    const signUp = service();

    signUp.setOpen(true, adminId);
    signUp.setOpen(true, adminId);
    signUp.setOpen(false, adminId);

    expect(recordActivity.mock.calls.map(([entry]) => entry.details)).toEqual([
      { open: true },
      { open: false },
    ]);
  });

  it('records the creation and the revocation of invitations, and 404s an unknown one', () => {
    const signUp = service();
    const { invitation } = signUp.create({ email: 'grace@example.com' }, adminId);
    signUp.revoke(invitation.id, adminId);

    expect(recordActivity.mock.calls.map(([entry]) => entry.action)).toEqual([
      'admin:invitation-created',
      'admin:invitation-revoked',
    ]);
    expect(() => signUp.revoke(invitation.id, adminId)).toThrow('No such invitation.');
  });

  it('never keeps the token of an invitation, only what finds it', () => {
    const signUp = service();
    const { invitation, url } = signUp.create({}, adminId);

    expect(JSON.stringify(signUp.list())).not.toContain(tokenOf(url));
    expect(invitation.expiresAt).toBe(new Date(START.getTime() + 7 * DAY_MS).toISOString());
  });
});
