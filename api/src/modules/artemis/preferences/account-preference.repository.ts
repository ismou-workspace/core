import type { Preferences } from '@ismou-workspace/artemis-contracts';
import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { accountPreferences, type EffectSettings } from './account-preference.entity';

export function createAccountPreferenceRepository(database: ArtemisDatabase) {
  return {
    find(accountId: string): Preferences | undefined {
      const row = database
        .select()
        .from(accountPreferences)
        .where(eq(accountPreferences.accountId, accountId))
        .get();
      return (
        row && {
          responseLength: row.responseLength,
          showProgress: row.showProgress,
          showSteps: row.showSteps,
          developerMode: row.developerMode,
        }
      );
    },

    replace(accountId: string, preferences: Preferences): void {
      const values = { ...preferences, updatedAt: new Date() };
      database
        .insert(accountPreferences)
        .values({ accountId, ...values })
        .onConflictDoUpdate({ target: accountPreferences.accountId, set: values })
        .run();
    },

    effects(accountId: string): EffectSettings | null | undefined {
      return database
        .select({ effects: accountPreferences.effects })
        .from(accountPreferences)
        .where(eq(accountPreferences.accountId, accountId))
        .get()?.effects;
    },

    setEffects(accountId: string, effects: EffectSettings): void {
      const values = { effects, updatedAt: new Date() };
      database
        .insert(accountPreferences)
        .values({ accountId, ...values })
        .onConflictDoUpdate({ target: accountPreferences.accountId, set: values })
        .run();
    },

    delete(accountId: string): void {
      database.delete(accountPreferences).where(eq(accountPreferences.accountId, accountId)).run();
    },
  };
}

export type AccountPreferenceRepository = ReturnType<typeof createAccountPreferenceRepository>;
