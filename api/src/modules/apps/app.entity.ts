import type { AppManifest } from '@ismou-workspace/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * Enrolled apps, each one an OAuth client: its id is its `client_id`, and its manifest holds the
 * public keys it authenticates with (`private_key_jwt`). No secret is stored.
 */
export const apps = sqliteTable('apps', {
  /** The manifest id. */
  id: text().primaryKey(),
  /** The manifest's `url`, kept apart to find an app by its address. */
  url: text().notNull().unique(),
  /** The manifest in force. */
  manifest: text({ mode: 'json' }).$type<AppManifest>().notNull(),
  /** A manifest widening the app's trust, waiting for an administrator. */
  pendingManifest: text({ mode: 'json' }).$type<AppManifest>(),
  pendingManifestReceivedAt: integer({ mode: 'timestamp_ms' }),
  enrolledBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  enrolledAt: integer({ mode: 'timestamp_ms' }).notNull(),
  /** Where the app is listed, everywhere (admin, app switcher): ascending, set by administrators. */
  position: integer().notNull().default(0),
  /** Removed, but still to be brought back by Undo for a while. */
  removedAt: integer({ mode: 'timestamp_ms' }),
  /** What Undo restores beyond the row. */
  removalRestores: text({ mode: 'json' }).$type<{ installation: boolean }>(),
});
