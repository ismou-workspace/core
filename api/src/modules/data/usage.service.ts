import { statfs } from 'node:fs/promises';
import type { UsageAnswer } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { MarketplaceService } from '../marketplace/marketplace.service';
import type { StorageService } from '../storage/storage.service';
import type { AccountDataGateway } from './account-data.gateway';

const USAGE_TIMEOUT_MS = 3_000;

/** One app's share of what an account keeps here. */
export interface AppUsage {
  id: string;
  name: string;
  iconUrl: string;
  /** `null`: it didn't say. */
  usage: UsageAnswer | null;
  /** Whether it can empty a trash of its own. */
  canEmpty: boolean;
}

export interface AccountUsage {
  apps: AppUsage[];
  /** The sum of what was said. */
  bytes: number;
  /** Whether every app said. */
  complete: boolean;
}

export interface Disk {
  totalBytes: number;
  freeBytes: number;
}

export interface UsageServiceOptions {
  gateway: AccountDataGateway;
  storageService: Pick<StorageService, 'sizeOf'>;
  marketplaceService: Pick<MarketplaceService, 'dataBytes'>;
  /** The folder whose disk holds the instance's data. */
  dataFolder: string;
  logger: Logger;
}

export function createUsageService({
  gateway,
  storageService,
  marketplaceService,
  dataFolder,
  logger,
}: UsageServiceOptions) {
  return {
    /** What each app the account uses holds of its data, all asked at once. */
    async of(accountId: string): Promise<AccountUsage> {
      const holders = gateway
        .holdersOf(accountId)
        .filter(({ usage, emptyTrash }) => usage || emptyTrash);
      const apps = await Promise.all(
        holders.map(async ({ id, name, iconUrl, usage, emptyTrash }) => {
          const answer = await usage?.(AbortSignal.timeout(USAGE_TIMEOUT_MS)).catch(
            (error: unknown) => {
              logger.warn({ err: error, appId: id }, 'An app did not say what it holds');
              return null;
            },
          );
          return { id, name, iconUrl, usage: answer ?? null, canEmpty: Boolean(emptyTrash) };
        }),
      );
      return {
        apps,
        bytes: apps.reduce((total, { usage }) => total + (usage?.bytes ?? 0), 0),
        complete: apps.every(({ usage }) => usage),
      };
    },

    /** The size of the disk the data is on, `null` when the server can't tell. */
    async disk(): Promise<Disk | null> {
      try {
        const { bsize, blocks, bavail } = await statfs(dataFolder);
        return blocks > 0 ? { totalBytes: blocks * bsize, freeBytes: bavail * bsize } : null;
      } catch {
        return null;
      }
    },

    /** What an app takes on this server, for everyone: its files here and its data folder. */
    async spaceOfApp(appId: string): Promise<number> {
      return storageService.sizeOf(appId) + (await marketplaceService.dataBytes(appId));
    },
  };
}

export type UsageService = ReturnType<typeof createUsageService>;
