import { type AppAddressingMode, AppAddressingModeSchema } from '@ismou-workspace/core-contracts';
import { eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { marketplaceSettings } from './marketplace-setting.entity';

const APP_ADDRESSING = 'appAddressing';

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
  };
}

export type MarketplaceSettingRepository = ReturnType<typeof createMarketplaceSettingRepository>;
