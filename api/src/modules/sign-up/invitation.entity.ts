import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * Sign-up invitations: links an administrator gives, each creating one account while sign-up is
 * closed. Only the hash of their token is kept; it is shown once, at creation.
 */
export const accountInvitations = sqliteTable(
  'account_invitations',
  {
    id: text().primaryKey(),
    tokenHash: text().notNull().unique(),
    /** Only an account of this address may use it; anyone with the link when `null`. */
    email: text(),
    /** The first name of whom it is for. */
    name: text(),
    createdBy: text().references(() => accounts.id, { onDelete: 'set null' }),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    usedAt: integer({ mode: 'timestamp_ms' }),
    usedBy: text().references(() => accounts.id, { onDelete: 'set null' }),
  },
  (table) => [index('account_invitations_expires_at_idx').on(table.expiresAt)],
);
