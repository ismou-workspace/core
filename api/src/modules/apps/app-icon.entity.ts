import { blob, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { apps } from './app.entity';

/**
 * The core's copy of each enrolled app's icon (`APP_PROTOCOL_PATHS.icon`), taken at enrollment
 * and at each manifest the app sends: shown while the app is stopped, updating or unreachable.
 * Gone with the app.
 */
export const appIcons = sqliteTable('app_icons', {
  appId: text()
    .primaryKey()
    .references(() => apps.id, { onDelete: 'cascade' }),
  content: blob({ mode: 'buffer' }).notNull(),
  contentType: text().notNull(),
  /** A hash of the icon: its URL changes with it (`?v=`), so browsers keep it for long. */
  version: text().notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
