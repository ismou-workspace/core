import { randomUUID } from 'node:crypto';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * The app repositories administrators trust: the marketplace lists their apps, and the core runs
 * what they publish.
 */
export const appRepositories = sqliteTable('app_repositories', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  /** As the administrator gave it (`repositoryFilesUrl` reads it). */
  url: text().notNull().unique(),
  addedBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  addedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
