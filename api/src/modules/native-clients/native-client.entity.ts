import type { NativeClientManifest } from '@ismou-workspace/core-contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * Enrolled native clients (apps installed on devices), each one a public OAuth client: its id
 * is its `client_id`, its manifest says what it may ask for and where it is sent back.
 */
export const nativeClients = sqliteTable('native_clients', {
  /** The manifest id. */
  id: text().primaryKey(),
  /** The manifest in force. */
  manifest: text({ mode: 'json' }).$type<NativeClientManifest>().notNull(),
  enrolledBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  enrolledAt: integer({ mode: 'timestamp_ms' }).notNull(),
  /** Removed: it stays listed, and signs nobody in until enrolled again. */
  removedAt: integer({ mode: 'timestamp_ms' }),
});
