import { resolve } from 'node:path';
import { SECURITY_EVENTS, type SecurityEvent } from '@ismou-workspace/contracts';
import { createSilentLogger, IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCoreDatabase } from '../../../src/database/core-database';
import { createAccountDeletionNoticeRepository } from '../../../src/modules/apps/account-deletion-notice.repository';
import { createAccountDeletionNotifier } from '../../../src/modules/apps/account-deletion-notifier.service';
import type { RegisteredApp } from '../../../src/modules/apps/app.repository';

const ACCOUNT_ID = '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b';

const registered = (id: string, url: string): RegisteredApp => {
  const manifest = {
    id,
    url,
    name: id,
    permissions: ['account:read' as const],
    types: [],
    provides: {},
    accountData: [],
    jwks: { keys: [] },
  };
  return {
    app: {
      id,
      url,
      name: id,
      description: null,
      permissions: manifest.permissions,
      types: [],
      provides: {},
      iconUrl: `${url}/icon.svg`,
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
    },
    manifest,
    pendingManifest: null,
  };
};

const NOTES = registered('notes', 'http://notes.test');
const DRIVE = registered('drive', 'http://drive.test');

interface Delivery {
  appUrl: string;
  /** The app the event is for: the token's audience. */
  appId: string;
  event: SecurityEvent;
  subject: string;
}

let database: ReturnType<typeof openCoreDatabase>;
let enrolled: RegisteredApp[];
let deliveries: Delivery[];
/** App URLs that refuse notices for now. */
let down: Set<string>;
/** Lets the deliveries started in the background settle (failures are recorded after them). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function createNotifier() {
  return createAccountDeletionNotifier({
    apps: {
      list: () => enrolled,
      find: (id) => enrolled.find((candidate) => candidate.app.id === id),
    },
    notices: createAccountDeletionNoticeRepository(database.database),
    securityEvents: {
      deliver: async ({ id, url }, event, subject) => {
        if (down.has(url)) throw new Error('Unreachable.');
        deliveries.push({ appUrl: url, appId: id, event, subject });
      },
    },
    logger: createSilentLogger(),
  });
}

beforeEach(() => {
  database = openCoreDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../../drizzle'),
  });
  enrolled = [NOTES, DRIVE];
  deliveries = [];
  down = new Set();
});

afterEach(() => {
  vi.useRealTimers();
  database.close();
});

describe('account deletion notifier', () => {
  it('tells every enrolled app, each with an event of its own', async () => {
    const notifier = createNotifier();

    notifier.notify(ACCOUNT_ID);

    await vi.waitFor(() => expect(deliveries).toHaveLength(2));
    expect(deliveries).toEqual(
      expect.arrayContaining([
        {
          appUrl: NOTES.app.url,
          appId: 'notes',
          event: SECURITY_EVENTS.accountDeleted,
          subject: ACCOUNT_ID,
        },
        expect.objectContaining({ appUrl: DRIVE.app.url }),
      ]),
    );
    await notifier.retryDue();
    expect(deliveries).toHaveLength(2);
  });

  it('tells an app that was down again later, until it acknowledges', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const notifier = createNotifier();
    down.add(DRIVE.app.url);

    notifier.notify(ACCOUNT_ID);
    await vi.waitFor(() => expect(deliveries).toHaveLength(1));
    await settle();

    // Not due yet: the retry waits.
    await notifier.retryDue();
    expect(deliveries).toHaveLength(1);

    down.clear();
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await notifier.retryDue();
    expect(deliveries.map((delivery) => delivery.appUrl)).toEqual([NOTES.app.url, DRIVE.app.url]);

    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    await notifier.retryDue();
    expect(deliveries).toHaveLength(2);
  });

  it('never delivers one notice twice at once', async () => {
    const notifier = createNotifier();

    notifier.notify(ACCOUNT_ID);
    // The periodic retry fires while the first deliveries are still on their way.
    await notifier.retryDue();
    await vi.waitFor(() => expect(deliveries).toHaveLength(2));

    await notifier.retryDue();
    expect(deliveries).toHaveLength(2);
  });

  it('drops the notices of an app revoked meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const notifier = createNotifier();
    down.add(DRIVE.app.url);
    notifier.notify(ACCOUNT_ID);
    await vi.waitFor(() => expect(deliveries).toHaveLength(1));
    await settle();

    enrolled = [NOTES];
    down.clear();
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await notifier.retryDue();

    expect(deliveries).toHaveLength(1);
    enrolled = [NOTES, DRIVE];
    await notifier.retryDue();
    expect(deliveries).toHaveLength(1);
  });
});
