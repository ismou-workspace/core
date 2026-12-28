import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The files of the assistant's memory: their content is on the core storage. */
export const memoryFiles = sqliteTable(
  'artemis_memory_files',
  {
    /** Account id (OIDC `sub`). */
    accountId: text().notNull(),
    name: text().notNull(),
    /** Its content, a private file of this app on the core storage; none when it is empty. */
    storedFileId: text(),
    /** Counts its writes, from 1: the system context names it. */
    revision: integer().notNull(),
    /** Written by an answer that had read what someone else wrote: loading it is reading that. */
    outside: integer({ mode: 'boolean' }).notNull(),
    /** In characters. */
    size: integer().notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /** Forgotten, and still to be brought back until it is deleted. */
    removedAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.name] })],
);
