import { randomUUID } from 'node:crypto';
import type { AvatarReference, Locale, NotificationLevel } from '@ismou-workspace/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable('accounts', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  avatar: text().$type<AvatarReference>().notNull(),
  /** The account's language, in every app (`AccountPreferences`). */
  locale: text().$type<Locale>().notNull().default('en'),
  compactRows: integer({ mode: 'boolean' }).notNull().default(false),
  reducedMotion: integer({ mode: 'boolean' }).notNull().default(false),
  /** Which notifications reach the account's devices. */
  notificationLevel: text().$type<NotificationLevel>().notNull().default('important'),
  /** `null`: unchanged since the account was made. */
  passwordChangedAt: integer({ mode: 'timestamp_ms' }),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
