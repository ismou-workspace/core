import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  CORE_APP,
  corePage,
  coreStatus,
  holding,
  installation,
  json,
  settingsIndex,
  showAdmin,
} from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const backupPage = (items: unknown[], ...notices: unknown[]) => ({
  title: 'Backup',
  blocks: [
    ...notices,
    ...(items.length ? [{ block: 'list', id: 'backups', title: 'Restore a backup', items }] : []),
  ],
});

const appsRoutes = (apps: unknown[], installations: unknown[]) => ({
  'GET /api/apps': () => json({ apps }),
  'GET /api/marketplace/installations': () => json({ installations }),
  'GET /api/core/update': () => json(coreStatus()),
});

const card = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) });
const absent = (name: string) =>
  expect(screen.queryByRole('button', { name: new RegExp(`^${name}`) })).toBeNull();

describe('the administration cards', () => {
  it('shows people alone to who views people', async () => {
    showAdmin('/settings/admin', holding('admin:accounts:read'), settingsIndex(CORE_APP));
    await waitFor(async () =>
      expect((await card('People')).textContent).toContain('3 accounts, 1 pending invitation'),
    );
    await waitFor(() => expect(document.title).toBe('Admin | Settings · Ismou'));
    absent('Apps ');
    absent('Backup');
    absent('Activity log');
  });

  it('shows apps and Ismou to who views apps, with what waits', async () => {
    showAdmin('/settings/admin', holding('admin:apps:read'), {
      ...settingsIndex(CORE_APP),
      ...appsRoutes(
        [app({ pendingUpdate: { ...app(), receivedAt: '2026-12-02T10:00:00.000Z' } })],
        [
          installation({
            update: { version: '1.1.0', platform: '1.0.0', compatibility: 'compatible' },
          }),
        ],
      ),
    });
    await waitFor(async () =>
      expect((await card('Apps')).textContent).toContain('1 update available'),
    );
    expect((await card('Apps')).textContent).toContain('To review');
    expect((await card('Ismou')).textContent).toContain('1.0');
    expect((await card('Ismou')).textContent).toContain('Up to date');
    absent('People');
    absent('Backup');
  });

  it('shows backups and each app with administration to who manages apps', async () => {
    showAdmin('/settings/admin', holding('admin:apps:write'), {
      ...settingsIndex({
        id: 'mail',
        name: 'Mail server',
        iconUrl: 'http://core.test/icon.svg',
        tint: 'blue',
        place: 'apps',
        scopes: {
          administration: {
            state: 'ready',
            overview: {
              summary: 'Everything works',
              attention: { tone: 'danger', label: 'Not receiving' },
              entries: [],
            },
          },
        },
      }),
      [`GET ${corePage('backup')}`]: () =>
        json(backupPage([], { block: 'notice', tone: 'danger', title: 'The last backup failed' })),
    });
    const mail = await card('Mail server');
    expect(mail.textContent).toContain('Everything works');
    expect(mail.textContent).toContain('Not receiving');
    await waitFor(async () => expect((await card('Backup')).textContent).toContain('Never'));
    expect((await card('Backup')).textContent).toContain('Failed');
  });

  it('says the last backup was last night', async () => {
    const id = new Date(Date.now() - 3_600_000)
      .toISOString()
      .replace(/:/g, '-')
      .replace(/\.\d+Z/, 'Z');
    showAdmin('/settings/admin', holding('admin:apps:write'), {
      ...settingsIndex(),
      [`GET ${corePage('backup')}`]: () => json(backupPage([{ id, title: 'Dec 28, 2026' }])),
    });
    await waitFor(async () => expect((await card('Backup')).textContent).toContain('Last night'));
  });

  it('shows the log to who views it', async () => {
    showAdmin('/settings/admin', holding('admin:logs:read'), settingsIndex());
    expect((await card('Activity log')).textContent).toContain('Last 90 days');
    absent('People');
  });

  it('says there is nothing to manage without a right', async () => {
    showAdmin('/settings/admin', holding(), settingsIndex());
    expect(await screen.findByText('Nothing to manage yet')).toBeTruthy();
  });
});
