import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CoreDatabase } from '../../database/core-database';
import { instanceSettings } from './instance-setting.entity';

const SIGN_UP_OPEN = 'signUpOpen';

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

    /** `updatedBy`: the administrator; `null` for the platform itself (tests). */
    setSignUpOpen(open: boolean, updatedBy: string | null) {
      write(SIGN_UP_OPEN, open, updatedBy);
    },
  };
}

export type InstanceSettingRepository = ReturnType<typeof createInstanceSettingRepository>;
