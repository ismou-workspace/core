import { resolve } from 'node:path';
import { IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCoreDatabase } from '../../../src/database/core-database';
import { createAccountRepository } from '../../../src/modules/accounts/account.repository';
import { createBrowserSessionRepository } from '../../../src/modules/sessions/browser-session.repository';
import {
  BROWSER_SESSION_TTL_MS,
  createBrowserSessionService,
} from '../../../src/modules/sessions/browser-session.service';

let database: ReturnType<typeof openCoreDatabase>;
let accountId: string;
const recordActivity = vi.fn();

const service = () =>
  createBrowserSessionService({
    sessions: createBrowserSessionRepository(database.database),
    recordActivity,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
  recordActivity.mockClear();
  database = openCoreDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../../drizzle'),
  });
  accountId = createAccountRepository(database.database, { coreUrl: 'http://core.test' }).create({
    email: 'ada@example.com',
    name: 'Ada',
    passwordHash: 'x',
    avatar: 'generated:7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f',
    permissions: [],
  });
});
afterEach(() => {
  database.close();
  vi.useRealTimers();
});

describe('browser sessions', () => {
  it('expire after a week, so a stolen cookie does not live forever', () => {
    const sessions = service();
    const token = sessions.start(accountId);

    vi.advanceTimersByTime(BROWSER_SESSION_TTL_MS - 1);
    expect(sessions.findAccountId(token)).toBe(accountId);
    vi.advanceTimersByTime(1);
    expect(sessions.findAccountId(token)).toBeUndefined();
  });

  it('sign out one browser, and record it once', () => {
    const sessions = service();
    const token = sessions.start(accountId);

    sessions.revoke(token);
    sessions.revoke(token);
    sessions.revoke('not-a-token');

    expect(sessions.findAccountId(token)).toBeUndefined();
    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith({ action: 'account:signed-out', accountId });
  });

  it('sign every other browser out, keeping the one asking', () => {
    const sessions = service();
    const kept = sessions.start(accountId);
    const other = sessions.start(accountId);

    sessions.revokeOthers(accountId, kept);

    expect(sessions.findAccountId(kept)).toBe(accountId);
    expect(sessions.findAccountId(other)).toBeUndefined();
  });
});
