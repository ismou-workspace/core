import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The addresses each account wrote or a web search gave it: the only ones Artemis fetches again
 * for what an answer shows (a product's page, a site's icon).
 */
export const seenAddresses = sqliteTable(
  'artemis_seen_addresses',
  {
    accountId: text().notNull(),
    address: text().notNull(),
    host: text().notNull(),
    seenAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.address] })],
);
