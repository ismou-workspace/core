import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/** Sign-in sessions of browsers on the core (single sign-on). Tokens are stored hashed. */
export const browserSessions = sqliteTable(
  'browser_sessions',
  {
    /** What the list of devices names it by: never the token. */
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    tokenHash: text().notNull().unique(),
    accountId: text()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    userAgent: text().notNull(),
    /** The single sign-on session the browser's apps signed in with. */
    oidcSessionUid: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: integer({ mode: 'timestamp_ms' }).notNull(),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /** Signed out, but still to be brought back by Undo for a moment. */
    revokedAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [index('browser_sessions_account_idx').on(table.accountId)],
);
