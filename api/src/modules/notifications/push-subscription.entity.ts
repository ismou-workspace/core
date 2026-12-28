import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';
import { browserSessions } from '../sessions/browser-session.entity';

/** A browser receiving notifications by Web Push: one per session, gone with it. */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    browserSessionId: text()
      .notNull()
      .unique()
      .references(() => browserSessions.id, { onDelete: 'cascade' }),
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('push_subscriptions_account_idx').on(table.accountId)],
);
