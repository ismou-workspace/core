import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CoreDatabase } from '../../database/core-database';
import { instanceSettings } from './instance-setting.entity';

const SIGN_UP_OPEN = 'signUpOpen';
const WEB_PUSH_KEYS = 'webPushKeys';
const BACKUP_SCHEDULE = 'backupSchedule';
const BACKUP_FAILED = 'backupsFailedAt';

const BackupScheduleSchema = z.object({
  frequency: z.enum(['daily', 'weekly']),
  keep: z.enum(['week', 'month', 'year']),
  folder: z.string().optional(),
});
const BackupFailureSchema = z.object({
  at: z.string(),
  reason: z.string(),
  needed: z.number().optional(),
});

export function createInstanceSettingRepository(database: CoreDatabase) {
  const read = (key: string) =>
    database.select().from(instanceSettings).where(eq(instanceSettings.key, key)).get()?.value;

  const write = (key: string, value: unknown, updatedBy: string | null) => {
    const values = { value, updatedBy, updatedAt: new Date() };
    database
      .insert(instanceSettings)
      .values({ key, ...values })
      .onConflictDoUpdate({ target: instanceSettings.key, set: values })
      .run();
  };

  return {
    /** Whether anyone may sign up: closed (invitations only) unless an administrator opened it. */
    signUpOpen(): boolean {
      return z
        .boolean()
        .catch(false)
        .parse(read(SIGN_UP_OPEN) ?? false);
    },

    /** The keys signing Web Push, sealed; `undefined` until first made. */
    webPushKeys(): string | undefined {
      return z.string().optional().catch(undefined).parse(read(WEB_PUSH_KEYS));
    },

    setWebPushKeys(sealed: string) {
      write(WEB_PUSH_KEYS, sealed, null);
    },

    /** When backups run: every night and kept a month, until changed. */
    backupSchedule() {
      return BackupScheduleSchema.catch({ frequency: 'daily', keep: 'month' }).parse(
        read(BACKUP_SCHEDULE),
      );
    },

    setBackupSchedule(schedule: z.input<typeof BackupScheduleSchema>, updatedBy: string) {
      write(BACKUP_SCHEDULE, schedule, updatedBy);
    },

    /** How the last backup failed, `undefined` when it didn't. */
    backupFailure() {
      return BackupFailureSchema.optional().catch(undefined).parse(read(BACKUP_FAILED));
    },

    setBackupFailure(failure: z.input<typeof BackupFailureSchema> | null) {
      if (failure) write(BACKUP_FAILED, failure, null);
      else database.delete(instanceSettings).where(eq(instanceSettings.key, BACKUP_FAILED)).run();
    },

    /** `updatedBy`: the administrator; `null` for the platform itself (tests). */
    setSignUpOpen(open: boolean, updatedBy: string | null) {
      write(SIGN_UP_OPEN, open, updatedBy);
    },
  };
}

export type InstanceSettingRepository = ReturnType<typeof createInstanceSettingRepository>;
