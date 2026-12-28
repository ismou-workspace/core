import type { Logger } from '@ismou-workspace/server-kit';
import type { RecordActivity } from '../activity/activity-log.service';
import type { AccountDataGateway } from './account-data.gateway';
import type { UsageService } from './usage.service';

const EMPTY_TIMEOUT_MS = 120_000;

export interface EmptiedTrash {
  /** What was freed. */
  bytes: number;
  /** The names of the apps that didn't answer. */
  failed: string[];
}

export interface TrashServiceOptions {
  gateway: AccountDataGateway;
  usage: Pick<UsageService, 'of'>;
  recordActivity: RecordActivity;
  logger: Logger;
}

export function createTrashService({
  gateway,
  usage,
  recordActivity,
  logger,
}: TrashServiceOptions) {
  return {
    /** Empties the trash of every app that has something there, one after the other. */
    async emptyAll(accountId: string): Promise<EmptiedTrash> {
      const { apps } = await usage.of(accountId);
      const holders = gateway.holdersOf(accountId);
      let bytes = 0;
      let asked = false;
      const failed: string[] = [];
      for (const app of apps) {
        if (!app.canEmpty || app.usage?.trashBytes === 0) continue;
        // One that didn't say what it holds isn't emptied blind: it is named.
        const empty = holders.find(({ id }) => id === app.id)?.emptyTrash;
        if (!app.usage || !empty) {
          failed.push(app.name);
          continue;
        }
        asked = true;
        try {
          bytes += (await empty(AbortSignal.timeout(EMPTY_TIMEOUT_MS))).bytes;
        } catch (error) {
          logger.warn({ err: error, appId: app.id }, 'An app did not empty its trash');
          failed.push(app.name);
        }
      }
      if (asked) recordActivity({ action: 'account:trash-emptied', accountId });
      return { bytes, failed };
    },
  };
}

export type TrashService = ReturnType<typeof createTrashService>;
