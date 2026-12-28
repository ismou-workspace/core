import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/** The platform's own settings (Admin › General), one row each; a missing one is its default. */
export const instanceSettings = sqliteTable('instance_settings', {
  key: text().primaryKey(),
  value: text({ mode: 'json' }).notNull(),
  updatedBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
