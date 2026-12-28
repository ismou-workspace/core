import { eq, lte } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { accountDeletionNotices } from './account-deletion-notice.entity';

/** A notice still to deliver to an app. */
export interface AccountDeletionNotice {
  id: string;
  appId: string;
  accountId: string;
  attempts: number;
}

export function createAccountDeletionNoticeRepository(database: CoreDatabase) {
  return {
    /** One notice per app, due now. Returns them. */
    create(accountId: string, appIds: readonly string[]): AccountDeletionNotice[] {
      if (appIds.length === 0) return [];
      const now = new Date();
      return database
        .insert(accountDeletionNotices)
        .values(appIds.map((appId) => ({ appId, accountId, nextAttemptAt: now, createdAt: now })))
        .returning({
          id: accountDeletionNotices.id,
          appId: accountDeletionNotices.appId,
          accountId: accountDeletionNotices.accountId,
          attempts: accountDeletionNotices.attempts,
        })
        .all();
    },

    listDue(now: Date): AccountDeletionNotice[] {
      return database
        .select({
          id: accountDeletionNotices.id,
          appId: accountDeletionNotices.appId,
          accountId: accountDeletionNotices.accountId,
          attempts: accountDeletionNotices.attempts,
        })
        .from(accountDeletionNotices)
        .where(lte(accountDeletionNotices.nextAttemptAt, now))
        .all();
    },

    /** After a failed delivery: one more attempt, at `nextAttemptAt`. */
    postpone(id: string, attempts: number, nextAttemptAt: Date): void {
      database
        .update(accountDeletionNotices)
        .set({ attempts, nextAttemptAt })
        .where(eq(accountDeletionNotices.id, id))
        .run();
    },

    /** Delivered, or its app is gone. */
    delete(id: string): void {
      database.delete(accountDeletionNotices).where(eq(accountDeletionNotices.id, id)).run();
    },
  };
}

export type AccountDeletionNoticeRepository = ReturnType<
  typeof createAccountDeletionNoticeRepository
>;
