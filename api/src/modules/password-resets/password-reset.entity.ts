import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/** A link an administrator gave to choose a new password: one per account, its token hashed. */
export const passwordResets = sqliteTable('password_resets', {
  tokenHash: text().primaryKey(),
  accountId: text()
    .notNull()
    .unique()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  createdBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
