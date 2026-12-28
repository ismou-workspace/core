import type { Permission } from '@ismou-workspace/contracts';
import { primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from './account.entity';

export const accountPermissions = sqliteTable(
  'account_permissions',
  {
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    permission: text().$type<Permission>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.permission] })],
);
