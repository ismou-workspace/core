import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Notices of a deleted account an app has not acknowledged yet: kept until it does, and retried
 * meanwhile. `appId` and `accountId` are not foreign keys: the account is gone, and a revoked
 * app's notices are dropped when they come due.
 */
export const accountDeletionNotices = sqliteTable(
  'account_deletion_notices',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    appId: text().notNull(),
    accountId: text().notNull(),
    /** Failed deliveries so far: the delay before the next one grows with them. */
    attempts: integer().notNull().default(0),
    nextAttemptAt: integer({ mode: 'timestamp_ms' }).notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('account_deletion_notices_next_attempt_index').on(table.nextAttemptAt)],
);
