import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The tools an account allowed for good: Artemis runs them without asking. */
export const allowedTools = sqliteTable(
  'artemis_allowed_tools',
  {
    accountId: text().notNull(),
    /** The model's tool: `calendar_reschedule`. */
    tool: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.tool] })],
);
