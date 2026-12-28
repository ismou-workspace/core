import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * Shares of entities, for every type alike (see docs/architecture/entities/permissions-and-sharing.md):
 * one account's permissions on one entity and what descends from it. A share belongs to the
 * entity: it goes with its account and with its owner's, never with whoever granted it. The
 * provider is not a foreign key: a revoked app enrolled again finds its shares back.
 */
export const entityShares = sqliteTable(
  'entity_shares',
  {
    type: text().notNull(),
    providerId: text().notNull(),
    ownerId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    entityId: text().notNull(),
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** Complete: everything they build on is included. */
    permissions: text({ mode: 'json' }).$type<string[]>().notNull(),
    grantedBy: text().references(() => accounts.id, { onDelete: 'set null' }),
    grantedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.type, table.providerId, table.ownerId, table.entityId, table.accountId],
    }),
    // Lists: every share an account holds on entities of some types.
    index('entity_shares_account_type_idx').on(table.accountId, table.type),
  ],
);
