import type { DelegablePermission } from '@ismou-workspace/contracts';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * What an account allowed an app or a native client (`appId`: its client id), once and for all:
 * it is asked again only for permissions it never allowed. Gone with the account, and with the
 * client when it is revoked (`deleteByApp`: the client id names a row of `apps` or of
 * `native_clients`, hence no foreign key).
 */
export const appConsents = sqliteTable(
  'app_consents',
  {
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    appId: text().notNull(),
    permissions: text({ mode: 'json' }).$type<DelegablePermission[]>().notNull(),
    consentedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.appId] })],
);
