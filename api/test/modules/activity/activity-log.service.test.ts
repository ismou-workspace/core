import { resolve } from 'node:path';
import { type Account, APP_PROTOCOL_PATHS, appEndpoint } from '@ismou-workspace/contracts';
import { ACTIVITY_PAGE_SIZE, type EnrolledApp } from '@ismou-workspace/core-contracts';
import { createSilentLogger, IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCoreDatabase } from '../../../src/database/core-database';
import { createActivityEventRepository } from '../../../src/modules/activity/activity-event.repository';
import {
  ACTIVITY_EVENT_TTL_MS,
  type ActivityLog,
  createActivityLog,
} from '../../../src/modules/activity/activity-log.service';

const ADA: Account = {
  id: '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  avatar: { kind: 'generated', seed: '7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f' },
};
const GONE_ACCOUNT_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const NOTES: EnrolledApp = {
  id: 'notes',
  url: 'http://notes.test',
  name: 'Notes',
  description: null,
  permissions: ['account:read', 'contacts.contact:read', 'directory:read'],
  types: [],
  // It reports in the namespace of what it provides: `contacts`.
  provides: { 'contacts.contact': { operations: ['list', 'read'], tools: [] } },
  iconUrl: 'http://notes.test/.well-known/ismou/icon.svg',
  enrolledAt: new Date(0).toISOString(),
  kinds: {},
  handles: {},
  listed: true,
  providers: {},
  tint: null,
  goKey: null,
  settings: null,
  commands: [],
  opens: {},
  search: null,
  pendingUpdate: null,
};

const START = new Date('2026-12-01T10:00:00.000Z');

let database: ReturnType<typeof openCoreDatabase>;
let clock: Date;
let activityLog: ActivityLog;

/** Moves the clock forward, so every event gets its own time. */
const tick = (ms = 1000) => {
  clock = new Date(clock.getTime() + ms);
};

beforeEach(() => {
  database = openCoreDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../../drizzle'),
  });
  clock = START;
  activityLog = createActivityLog({
    events: createActivityEventRepository(database.database),
    findAccounts: (ids) => [ADA].filter(({ id }) => ids.includes(id)),
    listApps: () => [NOTES],
    logger: createSilentLogger(),
    now: () => clock,
  });
});

afterEach(() => database.close());

describe('record', () => {
  it('stores events and resolves their account and app, newest first', () => {
    activityLog.record({ action: 'account:signed-in', accountId: ADA.id });
    tick();
    activityLog.record({ action: 'app:enrolled', accountId: ADA.id, appId: NOTES.id });
    tick();
    activityLog.record({ action: 'account:deleted', accountId: GONE_ACCOUNT_ID });

    const { events, nextCursor } = activityLog.list({});

    expect(nextCursor).toBeNull();
    expect(events.map(({ action }) => action)).toEqual([
      'account:deleted',
      'app:enrolled',
      'account:signed-in',
    ]);
    expect(events[0]).toMatchObject({ accountId: GONE_ACCOUNT_ID, account: null, app: null });
    expect(events[1]).toMatchObject({
      level: 'info',
      account: ADA,
      appId: NOTES.id,
      app: {
        id: NOTES.id,
        name: 'Notes',
        iconUrl: appEndpoint(NOTES.url, APP_PROTOCOL_PATHS.icon),
      },
      details: {},
    });
    expect(events[2]?.occurredAt).toBe(START.toISOString());
  });

  it('never throws: a failure is logged and swallowed', () => {
    const logger = createSilentLogger();
    const logError = vi.spyOn(logger, 'error');
    const failing = createActivityLog({
      events: {
        ...createActivityEventRepository(database.database),
        create: () => {
          throw new Error('disk full');
        },
      },
      findAccounts: () => [],
      listApps: () => [],
      logger,
    });

    expect(() => failing.record({ action: 'account:signed-in' })).not.toThrow();
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe('report', () => {
  it("records an app's event in one of its own namespaces", () => {
    activityLog.report(NOTES, {
      level: 'warn',
      action: 'contacts:contact-deleted',
      accountId: ADA.id,
      details: { contactId: 'c-1' },
    });

    expect(activityLog.list({}).events[0]).toMatchObject({
      level: 'warn',
      action: 'contacts:contact-deleted',
      appId: NOTES.id,
      accountId: ADA.id,
      details: { contactId: 'c-1' },
    });
  });

  it.each(['account:signed-in', 'directory:searched', 'admin:permissions-changed', 'notes:x'])(
    'refuses %s, outside its namespaces',
    (action) => {
      expect(() => activityLog.report(NOTES, { level: 'info', action })).toThrow(
        expect.objectContaining({ status: 403 }),
      );
      expect(activityLog.list({}).events).toEqual([]);
    },
  );
});

describe('who acted', () => {
  it('is told of an action an app made for the account, and filters on it', () => {
    activityLog.record({ action: 'account:signed-in', accountId: ADA.id });
    tick();
    activityLog.record({ action: 'entity:shared', accountId: ADA.id, viaAppId: NOTES.id });
    activityLog.report(NOTES, {
      level: 'info',
      action: 'contacts:contact-created',
      accountId: ADA.id,
      viaAppId: NOTES.id,
    });

    const { events } = activityLog.list({ viaAppId: NOTES.id });

    expect(events.map(({ action }) => action).sort()).toEqual([
      'contacts:contact-created',
      'entity:shared',
    ]);
    expect(events[0]).toMatchObject({ viaAppId: NOTES.id, via: { name: NOTES.name } });
    expect(activityLog.list({}).events.at(-1)).toMatchObject({ viaAppId: null, via: null });
  });

  it('refuses a report naming an app the platform does not know', () => {
    expect(() =>
      activityLog.report(NOTES, {
        level: 'info',
        action: 'contacts:contact-created',
        viaAppId: 'stranger',
      }),
    ).toThrow('No app "stranger"');
    expect(activityLog.list({}).events).toEqual([]);
  });
});

describe('list filters', () => {
  beforeEach(() => {
    activityLog.record({ action: 'account:signed-in', accountId: ADA.id });
    tick();
    activityLog.record({
      action: 'account:sign-in-failed',
      level: 'warn',
      details: { email: 'who@example.com' },
    });
    tick();
    activityLog.report(NOTES, { level: 'error', action: 'contacts:import-failed' });
    tick();
    activityLog.report(NOTES, {
      level: 'info',
      action: 'contacts:contact-created',
      accountId: ADA.id,
    });
  });

  const actions = (query: Parameters<ActivityLog['list']>[0]) =>
    activityLog.list(query).events.map(({ action }) => action);

  it('by account', () => {
    expect(actions({ accountId: ADA.id })).toEqual([
      'contacts:contact-created',
      'account:signed-in',
    ]);
  });

  it('by app, or the core itself', () => {
    expect(actions({ appId: NOTES.id })).toEqual([
      'contacts:contact-created',
      'contacts:import-failed',
    ]);
    expect(actions({ appId: 'core' })).toEqual(['account:sign-in-failed', 'account:signed-in']);
  });

  it('by minimum level', () => {
    expect(actions({ level: 'warn' })).toEqual([
      'contacts:import-failed',
      'account:sign-in-failed',
    ]);
    expect(actions({ level: 'error' })).toEqual(['contacts:import-failed']);
  });

  it('by action', () => {
    expect(actions({ action: 'account:signed-in' })).toEqual(['account:signed-in']);
  });

  it('by period, bounds included', () => {
    expect(
      actions({
        from: new Date(START.getTime() + 1000).toISOString(),
        to: new Date(START.getTime() + 2000).toISOString(),
      }),
    ).toEqual(['contacts:import-failed', 'account:sign-in-failed']);
  });
});

describe('pagination', () => {
  it('pages newest first with a cursor, events of the same instant included', () => {
    const total = ACTIVITY_PAGE_SIZE * 2 + 7;
    for (let index = 0; index < total; index++) {
      // Two events per instant: the cursor must break ties.
      if (index % 2 === 0) tick();
      activityLog.record({ action: 'account:signed-in', details: { index } });
    }

    const seen: number[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = activityLog.list({ cursor });
      seen.push(...page.events.map(({ details }) => details.index as number));
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    expect(seen[0]).toBeGreaterThan(seen.at(-1) ?? Number.POSITIVE_INFINITY);
  });

  it('rejects an invalid cursor', () => {
    expect(() => activityLog.list({ cursor: 'not-a-cursor' })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });
});

describe('retention', () => {
  it('purges the events older than 90 days', () => {
    activityLog.record({ action: 'account:signed-in', details: { kept: false } });
    tick(ACTIVITY_EVENT_TTL_MS / 2);
    activityLog.record({ action: 'account:signed-in', details: { kept: true } });
    tick(ACTIVITY_EVENT_TTL_MS / 2 + 1);

    expect(activityLog.purgeExpired()).toBe(1);
    expect(activityLog.list({}).events.map(({ details }) => details)).toEqual([{ kept: true }]);
  });

  it('purges at once when scheduled, then daily without holding the process', () => {
    vi.useFakeTimers();
    try {
      activityLog.record({ action: 'account:signed-in' });
      tick(ACTIVITY_EVENT_TTL_MS + 1);
      const stop = activityLog.scheduleRetention();
      expect(activityLog.list({}).events).toEqual([]);

      activityLog.record({ action: 'account:signed-in' });
      tick(ACTIVITY_EVENT_TTL_MS + 1);
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      expect(activityLog.list({}).events).toEqual([]);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
