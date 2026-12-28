import { randomUUID } from 'node:crypto';
import type { NOTIFICATION_IMPORTANCES } from '@ismou-workspace/contracts';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/** What apps told an account, in its language, kept a while. */
export const notifications = sqliteTable(
  'notifications',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    appId: text().notNull(),
    level: text().$type<(typeof NOTIFICATION_IMPORTANCES)[number]>().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    /** Where it leads in the app; `null`: the app's home. */
    path: text(),
    /** Posted again under the same tag, it replaces the earlier one. */
    tag: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    readAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [
    index('notifications_account_idx').on(table.accountId, table.createdAt),
    uniqueIndex('notifications_tag_idx')
      .on(table.accountId, table.appId, table.tag)
      .where(sql`${table.tag} is not null`),
  ],
);
