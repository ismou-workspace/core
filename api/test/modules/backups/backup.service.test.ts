import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupRunner } from '../../../src/modules/backups/backup.runner';
import {
  type BackupFailure,
  type BackupServiceOptions,
  createBackupService,
} from '../../../src/modules/backups/backup.service';
import { lastDue, nextRun } from '../../../src/modules/backups/backup-schedule';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ismou-backup-service-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(folder, { recursive: true, force: true });
});

function serviceWith(run: BackupRunner, options: Partial<BackupServiceOptions> = {}) {
  let failure: BackupFailure | undefined;
  const told: string[] = [];
  const service = createBackupService({
    databasePath: join(folder, 'core.db'),
    defaultFolder: join(folder, 'backups'),
    appsFolder: join(folder, 'apps'),
    coreHome: join(folder, 'core'),
    coreVersion: '1.0.0',
    key: new Uint8Array(32),
    settings: {
      backupSchedule: () => ({ frequency: 'daily', keep: 'month' }),
      setBackupSchedule: () => {},
      backupFailure: () => failure,
      setBackupFailure: (next) => {
        failure = next ?? undefined;
      },
    },
    run,
    apps: async () => [],
    notCovered: () => [],
    blocked: () => null,
    dataSince: () => null,
    recordActivity: () => {},
    failed: async ({ reason }) => void told.push(reason),
    logger: createSilentLogger(),
    ...options,
  });
  return { service, told };
}

const done = { id: 'done' } as Awaited<ReturnType<BackupRunner>>;

describe('the schedule', () => {
  it('runs at three, every night or on Sundays', () => {
    // A Friday.
    const now = new Date(2026, 4, 1, 12);

    expect(nextRun(now, 'daily')).toEqual(new Date(2026, 4, 2, 3));
    expect(lastDue(now, 'daily')).toEqual(new Date(2026, 4, 1, 3));
    expect(nextRun(now, 'weekly')).toEqual(new Date(2026, 4, 3, 3));
    expect(lastDue(now, 'weekly')).toEqual(new Date(2026, 3, 26, 3));
  });

  it('makes up a missed night ten minutes after the start, then waits for the next', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 1, 12) });
    const run = vi.fn<BackupRunner>(async () => done);
    const { service } = serviceWith(run, { dataSince: () => new Date(2026, 3, 1) });

    await service.startSchedule();
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(run).toHaveBeenCalledTimes(1);
    // The next run is armed once this one is over, old backups removed.
    await vi.waitFor(() => expect(service.running()).toBeNull());
    await vi.advanceTimersByTimeAsync(15 * 60 * 60_000);
    expect(run).toHaveBeenCalledTimes(2);
    service.stop();
  });

  it('waits for the night when nothing was missed', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 1, 12) });
    const run = vi.fn<BackupRunner>(async () => done);
    const { service } = serviceWith(run, { dataSince: () => new Date(2026, 4, 1, 11) });

    await service.startSchedule();
    await vi.advanceTimersByTimeAsync(14 * 60 * 60_000);

    expect(run).not.toHaveBeenCalled();
    service.stop();
  });
});

describe('running', () => {
  it('is refused while Ismou changes, and one at a time', async () => {
    let release = () => {};
    const { service } = serviceWith(
      () =>
        new Promise((resolve) => {
          release = () => resolve(done);
        }),
    );
    const updating = serviceWith(async () => done, { blocked: () => 'Ismou is being updated.' });

    expect(() => updating.service.start(null)).toThrow('Ismou is being updated.');
    const first = service.start(null);
    expect(() => service.start(null)).toThrow('A backup or a restore is running.');
    await vi.waitFor(() => expect(service.running()).not.toBeNull());
    await new Promise((resolve) => setImmediate(resolve));
    release();
    await first.done;
    expect(service.busy()).toBe(false);
  });

  it('keeps why it failed and tells the administrators, until one succeeds', async () => {
    let fails = true;
    const { service, told } = serviceWith(async () => {
      if (fails) throw new Error('The disk went away.');
      return done;
    });

    await service.start(null).done;
    expect(service.lastFailure()?.reason).toBe('The disk went away.');
    expect(told).toEqual(['The disk went away.']);
    fails = false;
    await service.start(null).done;

    expect(service.lastFailure()).toBeNull();
  });

  it('takes no folder of the apps’ or the core’s own', async () => {
    const { service } = serviceWith(async () => done);

    for (const taken of ['apps', 'apps/notes', 'core']) {
      expect(await service.change({ folder: join(folder, taken) }, 'ada')).toBe(false);
    }
    expect(await service.change({ folder: 'relative' }, 'ada')).toBe(false);
    expect(await service.change({ folder: join(folder, 'elsewhere') }, 'ada')).toBe(true);
  });
});
