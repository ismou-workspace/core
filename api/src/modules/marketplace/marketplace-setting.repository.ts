import { type AppAddressingMode, AppAddressingModeSchema } from '@ismou-workspace/contracts';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CoreDatabase } from '../../database/core-database';
import { marketplaceSettings } from './marketplace-setting.entity';

const APP_ADDRESSING = 'appAddressing';
const AUTOMATIC_UPDATES = 'automaticUpdates';

export function createMarketplaceSettingRepository(database: CoreDatabase) {
  const read = (key: string) =>
    database.select().from(marketplaceSettings).where(eq(marketplaceSettings.key, key)).get()
      ?.value;

  const write = (key: string, value: unknown, updatedBy: string | null) => {
    const values = { value, updatedBy, updatedAt: new Date() };
    database
      .insert(marketplaceSettings)
      .values({ key, ...values })
      .onConflictDoUpdate({ target: marketplaceSettings.key, set: values })
      .run();
  };

  return {
    /** How the core addresses the apps it runs: under a path of its origin unless switched. */
    appAddressing(): AppAddressingMode {
      return AppAddressingModeSchema.catch('path').parse(read(APP_ADDRESSING) ?? 'path');
    },

    setAppAddressing(mode: AppAddressingMode, updatedBy: string) {
      write(APP_ADDRESSING, mode, updatedBy);
    },

    /** Whether the core installs apps' patch releases by itself: yes, unless switched off. */
    automaticUpdates(): boolean {
      return z
        .boolean()
        .catch(true)
        .parse(read(AUTOMATIC_UPDATES) ?? true);
    },

    setAutomaticUpdates(automatic: boolean, updatedBy: string) {
      write(AUTOMATIC_UPDATES, automatic, updatedBy);
    },
  };
}

export type MarketplaceSettingRepository = ReturnType<typeof createMarketplaceSettingRepository>;
