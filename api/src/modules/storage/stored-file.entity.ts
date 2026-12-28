import { randomUUID } from 'node:crypto';
import type { FileVisibility } from '@ismou-workspace/contracts';
import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Files of the core storage, content included (SQLite BLOBs). `owner` is the id of the owning
 * app, or `CORE_FILE_OWNER` for the core's own files: no foreign key, so the core fits too, and
 * the app's lifecycle (revocation) deletes its files explicitly.
 */
export const storedFiles = sqliteTable(
  'stored_files',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    owner: text().notNull(),
    visibility: text().$type<FileVisibility>().notNull(),
    contentType: text().notNull(),
    size: integer().notNull(),
    content: blob({ mode: 'buffer' }).notNull(),
    /** SHA-256 of the content: its `ETag`. */
    hash: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('stored_files_owner_index').on(table.owner)],
);
