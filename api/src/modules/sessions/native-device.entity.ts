import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/** A device signed in with a native client: one grant of the OpenID provider. */
export const nativeDevices = sqliteTable(
  'native_devices',
  {
    grantId: text().primaryKey(),
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    clientId: text().notNull(),
    name: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('native_devices_account_idx').on(table.accountId)],
);
