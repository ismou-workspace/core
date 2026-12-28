import type { AppPackage } from '@ismou-workspace/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';
import { appRepositories } from './app-repository.entity';

/**
 * The apps the core runs, from the bundles of their packages. Not an enrollment: the core enrolls
 * the app once it runs, like any other (from the manifest it serves).
 */
export const installations = sqliteTable('installations', {
  /** The package's id: the app's. */
  appId: text().primaryKey(),
  /** Where it came from; `null` once that repository is removed (the app keeps running). */
  repositoryId: text().references(() => appRepositories.id, { onDelete: 'set null' }),
  /** The package installed: its bundle is what runs. */
  package: text({ mode: 'json' }).$type<AppPackage>().notNull(),
  installedBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  installedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  removedAt: integer({ mode: 'timestamp_ms' }),
  /** Its port, at an IP address: the app's address, which stays while it is installed. */
  port: integer().unique(),
});
